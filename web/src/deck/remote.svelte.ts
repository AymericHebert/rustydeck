// The real PC, over the live connection. Matches `src/live.rs`.
import { Live, type LiveState, type Message } from '../live.ts'
import type { Action } from './actions.ts'
import { Deck, type Outcome, type Page, type Pc, type Saved, type Theme, type Tile, type Wallpaper } from './deck.svelte.ts'
import type { Keys } from './keys.ts'
import { Tools } from './tools.svelte.ts'
import type { Person, Voice, Wish } from './voice.ts'

interface Volume { level: number; muted: boolean }

/** While a finger moves the slider, the PC's own news about the volume is late. */
const OWN_VOLUME_FOR = 600
const VOLUME_EVERY = 40
/** Discord does more for it than Windows does */
const LOUDNESS_EVERY = 100

export class Remote implements Pc {
  readonly tools: Tools
  readonly deck: Deck
  state = $state<LiveState>('connecting')
  /** Unknown until the PC has answered */
  paired = $state<boolean | null>(null)
  private volume = $state<Volume | null>(null)
  voice = $state.raw<Voice | null>(null)
  /** What fingers set just now, by person */
  private loud = $state<Record<string, number>>({})
  private loudTimers = new Map<string, { timer: ReturnType<typeof setTimeout>; sent: number }>()

  private readonly live: Live
  /** Of the program on the PC, when this page was opened */
  private version: unknown
  private nextRun = 0
  private running = new Map<number, (outcome: Outcome) => void>()

  // As text, because that is easy to compare. `saved` is what the PC has, `sent` may still be on its way.
  private saved = $state.raw<string | null>(null)
  private sent: string | null = null

  private toldVolume: Volume | null = null
  private movedAt = -Infinity
  private volumeTimer: ReturnType<typeof setTimeout> | undefined
  private volumeSent = -Infinity

  /** `editing` is for the PC's own window. The PC accepts changes from nowhere else. */
  constructor(address: string, private readonly keys: Pick<Keys, 'current' | 'works' | 'wrong'>, editing = false) {
    this.deck = new Deck(this, { editing })
    this.tools = new Tools(() => keys.current)
    this.live = new Live(address, {
      hello: () => ({ type: 'hello', key: keys.current }),
      message: (m) => this.receive(m),
      changed: () => this.changed(),
    })
  }

  start() {
    if (this.keys.current === undefined) {
      this.paired = false
      return () => {}
    }
    this.live.start()
    const hurry = () => document.visibilityState === 'visible' && this.live.hurry()
    document.addEventListener('visibilitychange', hurry)
    addEventListener('online', hurry)
    return () => {
      this.live.stop()
      document.removeEventListener('visibilitychange', hurry)
      removeEventListener('online', hurry)
    }
  }

  private changed() {
    this.state = this.live.state
    if (this.state === 'connected') return
    for (const done of this.running.values()) done({ ok: false, reason: 'No connection' })
    this.running.clear()
  }

  private receive(m: Message) {
    switch (m.type) {
      case 'welcome':
        // The program was replaced meanwhile. This page is still the old one, and nobody would notice
        if (this.version !== undefined && m.version !== this.version) return location.reload()
        this.version = m.version
        this.paired = true
        // What was still on its way may be lost
        this.sent = this.saved
        return this.keys.works()
      case 'unpaired':
        if (this.keys.wrong()) return this.live.start()
        this.live.stop()
        this.paired = false
        return
      case 'deck':
        // Also those of changes that aren't saved yet
        this.deck.actions = { ...this.deck.actions, ...(m.actions as Record<string, Action>) }
        return this.receiveDeck({ pages: m.pages as Page[], wallpaper: m.wallpaper as Wallpaper, theme: m.theme as Theme, hold: m.hold as number })
      case 'volume':
        this.toldVolume = m.volume as Volume | null
        return this.showVolume()
      case 'voice':
        this.voice = m.voice as Voice
        return
      case 'ran': {
        this.running.get(m.n as number)?.(m as unknown as Outcome)
        this.running.delete(m.n as number)
        return
      }
      case 'saved':
        if (m.ok) this.saved = this.sent
        else {
          // The PC's own pages follow right after this, and take the place of these
          this.sent = this.saved = null
          this.deck.say(m.reason as string)
        }
    }
  }

  // ---- what is saved

  private receiveDeck(saved: Saved) {
    const now = JSON.stringify(this.deck.saved)
    // Changes that the PC doesn't have yet, such as those made without a connection, are not lost for the changes of another window
    if (this.saved !== null && now !== this.saved) return this.save(now)
    if (JSON.stringify(saved) !== now) this.deck.load(saved)
    this.saved = this.sent = JSON.stringify(this.deck.saved)
  }

  /** Call when something has changed. */
  save(now: string) {
    if (this.saved === null || now === this.sent) return
    if (this.live.send({ type: 'save', ...this.withActions(JSON.parse(now)) })) this.sent = now
  }

  /** The PC has most of these actions already, but one that Undo brought back may be gone there. */
  private withActions(saved: Saved) {
    const tiles = saved.pages.flatMap((p) => p.tiles).flatMap((t) => [t, ...(t.inside ?? [])])
    const used = new Set(tiles.flatMap((t) => Object.values(t.does)))
    return { ...saved, actions: Object.fromEntries(Object.entries(this.deck.actions).filter(([id, a]) => used.has(id) && a.do)) }
  }

  /** True once the PC has everything. */
  get allSaved() {
    return this.saved === JSON.stringify(this.deck.saved)
  }

  // ---- actions and the volume

  run(action: string, confirmed: boolean): Promise<Outcome> {
    return this.ask({ type: 'run', action, confirmed })
  }

  wish(wish: Wish) {
    return this.ask({ type: 'voice', wish })
  }

  private ask(what: object): Promise<Outcome> {
    const n = this.nextRun++
    if (!this.live.send({ ...what, n })) return Promise.resolve({ ok: false, reason: 'No connection' })
    return new Promise((done) => this.running.set(n, done))
  }

  isOn(_tile: Tile) {
    return this.volume !== null && !this.volume.muted
  }

  value(_tile: Tile) {
    return this.volume?.level ?? 0
  }

  setValue(_tile: Tile, level: number) {
    if (!this.volume) return
    this.volume.level = level
    this.movedAt = performance.now()
    clearTimeout(this.volumeTimer)
    // Not for every tiny movement, but always the last one
    const wait = Math.max(0, VOLUME_EVERY - (this.movedAt - this.volumeSent))
    this.volumeTimer = setTimeout(() => {
      this.volumeSent = performance.now()
      this.live.send({ type: 'volume', level })
      this.volumeTimer = setTimeout(() => this.showVolume(), OWN_VOLUME_FOR)
    }, wait)
  }

  loudness(person: Person) {
    return this.loud[person.id] ?? person.volume
  }

  /** As for the volume, for every finger on its own. */
  setLoudness({ id }: Person, volume: number) {
    this.loud[id] = volume
    const { timer, sent } = this.loudTimers.get(id) ?? { sent: -Infinity }
    clearTimeout(timer)
    const wait = Math.max(0, LOUDNESS_EVERY - (performance.now() - sent))
    const send = () => {
      void this.wish({ do: 'loud', person: id, volume }).then(({ ok, reason }) => ok || this.deck.say(`${reason}.`))
      this.loudTimers.set(id, { timer: setTimeout(() => delete this.loud[id], OWN_VOLUME_FOR), sent: performance.now() })
    }
    this.loudTimers.set(id, { timer: setTimeout(send, wait), sent })
  }

  private showVolume() {
    const told = this.toldVolume
    const moving = told && this.volume && performance.now() - this.movedAt < OWN_VOLUME_FOR
    if (moving) this.volume!.muted = told.muted
    else this.volume = told && { ...told }
  }
}
