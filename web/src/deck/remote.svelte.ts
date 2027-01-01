// The real PC, over the live connection. Matches `src/live.rs`.
import { Live, type LiveState, type Message } from '../live.ts'
import { type Action, Deck, type Outcome, type Page, type Pc, type Tile } from './deck.svelte.ts'
import type { Keys } from './keys.ts'

interface Volume { level: number; muted: boolean }

/** While a finger moves the slider, the PC's own news about the volume is late. */
const OWN_VOLUME_FOR = 600
const VOLUME_EVERY = 40
/** Stop a little early, so that the last change is still saved. */
const EARLY = 3000

export class Remote implements Pc {
  readonly deck: Deck = new Deck(this)
  state = $state<LiveState>('connecting')
  /** Unknown until the PC has answered */
  paired = $state<boolean | null>(null)
  mayEdit = $state(false)
  private volume = $state<Volume | null>(null)

  private readonly live: Live
  private nextRun = 0
  private running = new Map<number, (outcome: Outcome) => void>()
  private editingEnds: ReturnType<typeof setTimeout> | undefined

  // Pages as text, because that is easy to compare. `saved` is what the PC has, `sent` may still be on its way.
  private saved: string | null = null
  private sent: string | null = null
  private justConnected = false
  /** Pages from another iPad, kept until editing ends here */
  private later: Page[] | null = null

  private toldVolume: Volume | null = null
  private movedAt = -Infinity
  private volumeTimer: ReturnType<typeof setTimeout> | undefined
  private volumeSent = -Infinity

  constructor(address: string, private readonly keys: Keys) {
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
        this.paired = true
        this.justConnected = true
        this.sent = this.saved
        return this.keys.works()
      case 'unpaired':
        if (this.keys.wrong()) return this.live.start()
        this.live.stop()
        this.paired = false
        return
      case 'deck':
        this.deck.actions = m.actions as Record<string, Action>
        return this.receivePages(m.pages as Page[])
      case 'volume':
        this.toldVolume = m.volume as Volume | null
        return this.showVolume()
      case 'editing':
        return this.allowEditing(m.seconds as number)
      case 'ran': {
        this.running.get(m.n as number)?.(m as unknown as Outcome)
        this.running.delete(m.n as number)
        return
      }
      case 'saved':
        if (m.ok) this.saved = this.sent
        else {
          // The PC's own pages follow right after this
          this.sent = this.saved
          this.later = null
          this.deck.edit(false)
          this.deck.say(m.reason as string)
        }
    }
  }

  // ---- pages

  private receivePages(pages: Page[]) {
    const now = JSON.stringify(this.deck.pages)
    const unsaved = this.justConnected && this.saved !== null && now !== this.saved
    this.justConnected = false
    // The connection was lost before the last changes arrived. Send them again.
    if (unsaved) this.save(now)
    else if (this.deck.editing) this.later = pages
    else if (JSON.stringify(pages) !== now) this.adopt(pages)
  }

  private adopt(pages: Page[]) {
    this.later = null
    this.deck.load(pages)
    this.saved = this.sent = JSON.stringify(this.deck.pages)
  }

  /** Call when the pages have changed, and when editing ends. */
  save(now: string) {
    if (this.saved === null) return
    if (now === this.sent) {
      if (!this.deck.editing && this.later) this.adopt(this.later)
    } else if (this.live.send({ type: 'save', pages: JSON.parse(now) })) {
      this.sent = now
      this.later = null
    }
  }

  askToEdit() {
    this.live.send({ type: 'edit' })
  }

  private allowEditing(seconds: number) {
    clearTimeout(this.editingEnds)
    const ms = seconds * 1000 - EARLY
    this.mayEdit = ms > 0
    if (this.mayEdit) {
      if (this.deck.waiting) this.deck.edit(true)
      this.editingEnds = setTimeout(() => this.allowEditing(0), ms)
    } else if (this.deck.editing) {
      this.deck.edit(false)
      this.deck.say('The time for editing is over. To go on, press Edit and allow it again on the PC.')
    }
  }

  // ---- actions and the volume

  run(action: string, confirmed: boolean): Promise<Outcome> {
    const n = this.nextRun++
    if (!this.live.send({ type: 'run', n, action, confirmed })) return Promise.resolve({ ok: false, reason: 'No connection' })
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

  private showVolume() {
    const told = this.toldVolume
    const moving = told && this.volume && performance.now() - this.movedAt < OWN_VOLUME_FOR
    if (moving) this.volume!.muted = told.muted
    else this.volume = told && { ...told }
  }
}
