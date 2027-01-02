// The real PC, over the live connection. Matches `src/live.rs`.
import { untrack } from 'svelte'
import { Live, type LiveState, type Message } from '../live.ts'
import type { Action } from './actions.ts'
import { Deck, type Outcome, type Page, type Pc, type Saved, type Theme, type Tile, type Wallpaper } from './deck.svelte.ts'
import { unframed } from './cover.ts'
import { Follow } from './follow.ts'
import type { Gauge, Limits, Reading } from './gauges.ts'
import type { Keys } from './keys.ts'
import { Mix, type Shown, type Sound } from './mixer.svelte.ts'
import { type Command, RemotePlayer } from './player.svelte.ts'
import { Stats } from './stats.svelte.ts'
import { Tools } from './tools.svelte.ts'
import type { Person, Voice, Wish } from './voice.ts'

interface Volume { level: number; muted: boolean }

/** While a finger moves the slider, the PC's own news about the volume is late. */
const OWN_VOLUME_FOR = 600
const VOLUME_EVERY = 40
/** Discord does more for it than Windows does */
const LOUDNESS_EVERY = 100

/** Where this iPad remembers its lock */
const LOCKED = 'locked'
const storage = () => (typeof localStorage === 'undefined' ? undefined : localStorage)
const NOTHING = JSON.stringify({ gauges: [], media: false, mixer: false, apps: false })

export class Remote implements Pc {
  readonly tools: Tools
  readonly deck: Deck
  state = $state<LiveState>('connecting')
  /** Unknown until the PC has answered */
  paired = $state<boolean | null>(null)
  readonly player: RemotePlayer
  readonly stats = new Stats()
  readonly mix = new Mix((wish) => this.ask({ type: 'mix', wish }), (text) => this.deck.say(text))
  /** Measured too, although no tile in view shows it: for choosing in the PC's window */
  alsoWatched = $state.raw<Gauge[]>([])
  private volume = $state<Volume | null>(null)
  private visible = $state(true)

  private readonly follow = new Follow()
  /** Goes up with news that may bring up another page */
  private news = $state(0)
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
    this.player = new RemotePlayer((command) => this.play(command), async (id, framed) => {
      try {
        const cover = await this.tools.cover(id)
        return URL.createObjectURL(framed ? await unframed(cover).catch(() => cover) : cover)
      } catch {
        // The next song comes with the next one
        return undefined
      }
    })
    if (!editing) {
      this.deck.locked = this.follow.locked = storage()?.getItem(LOCKED) === 'yes'
      this.deck.turned = () => this.follow.turned()
    }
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
    const hurry = () => {
      this.visible = document.visibilityState === 'visible'
      if (this.visible) this.live.hurry()
    }
    const stop = $effect.root(() => {
      $effect(() => this.watch())
      if (!this.deck.editing) $effect(() => this.goAlong())
    })
    document.addEventListener('visibilitychange', hurry)
    addEventListener('online', hurry)
    return () => {
      stop()
      this.live.stop()
      document.removeEventListener('visibilitychange', hurry)
      removeEventListener('online', hurry)
    }
  }

  private changed() {
    this.state = this.live.state
    if (this.state === 'connected') return
    // After it, the PC has forgotten what this page wanted
    this.watched = NOTHING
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
        this.deck.automatic = Boolean(m.automatic)
        this.deck.actions = { ...this.deck.actions, ...(m.actions as Record<string, Action>) }
        return this.receiveDeck({ pages: m.pages as Page[], wallpaper: m.wallpaper as Wallpaper, theme: m.theme as Theme, hold: m.hold as number, limits: m.limits as Limits })
      case 'volume':
        this.toldVolume = m.volume as Volume | null
        return this.showVolume()
      case 'voice':
        this.voice = m.voice as Voice
        return
      case 'stats':
        return this.stats.receive(m.stats as Partial<Record<Gauge, Reading | null>>)
      case 'media':
        return this.player.receive(m.song as Parameters<RemotePlayer['receive']>[0])
      case 'mix':
        return this.mix.receive(m.mix as Shown)
      case 'levels':
        return this.mix.hear(m.levels as number[])
      case 'apps':
        return this.mix.play(m.apps as Sound[])
      case 'front':
        this.follow.told(m.n as number, m.page as string | null)
        this.news++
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

  // ---- what the page in view shows

  /** The PC measures and reads only what somebody sees. */
  private watch() {
    const page = this.visible ? this.deck.current : undefined
    const tiles = page?.tiles ?? []
    const gauges = [...new Set([...tiles.flatMap((t) => (t.kind === 'stat' && t.gauges) || []), ...this.alsoWatched])].sort()
    const media = tiles.some((t) => t.kind === 'media')
    const apps = Boolean(page?.mixer)
    const wanted = { gauges, media, mixer: apps || tiles.some((t) => t.channel), apps }
    const text = JSON.stringify(wanted)
    if (this.state === 'connected' && text !== this.watched && this.live.send({ type: 'watch', ...wanted })) this.watched = text
  }
  private watched = NOTHING

  /** Goes to the page of the program in front, but never under a finger or a question. */
  private goAlong() {
    const { automatic, locked, touching, question, pages } = this.deck
    void this.news
    untrack(() => {
      if (locked !== this.follow.locked) {
        this.follow.lock(locked)
        storage()?.setItem(LOCKED, locked ? 'yes' : 'no')
      }
      const now = this.deck.current?.id
      if (!automatic || touching || question || now === undefined) return
      const next = this.follow.next(now)
      const page = next === null ? -1 : pages.findIndex((p) => p.id === next)
      if (page >= 0) this.deck.go(page)
    })
  }

  measured(tile: Tile) {
    return this.stats.of(tile, this.deck.limits)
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

  run(action: string, confirmed: boolean) {
    return this.ask({ type: 'run', action, confirmed })
  }

  wish(wish: Wish) {
    return this.ask({ type: 'voice', wish })
  }

  private play(command: Command) {
    return this.ask({ type: 'media', ...command })
  }

  private ask(message: object): Promise<Outcome> {
    const n = this.nextRun++
    if (!this.live.send({ ...message, n })) return Promise.resolve({ ok: false, reason: 'No connection' })
    return new Promise((done) => this.running.set(n, done))
  }

  isOn({ channel }: Tile) {
    if (channel) return !this.mix.muted(channel)
    return this.volume !== null && !this.volume.muted
  }

  value({ channel }: Tile) {
    if (channel) return this.mix.volume(channel)
    return this.volume?.level ?? 0
  }

  setValue({ channel }: Tile, level: number) {
    if (channel) return this.mix.setVolume(channel, level)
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
