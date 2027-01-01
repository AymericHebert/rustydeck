import { arrange, freeSpot, type Grid, type Layout, type Spot } from './layout.ts'

export const tones = ['plain', 'coral', 'blue', 'violet', 'green', 'pink', 'teal'] as const
export type Tone = (typeof tones)[number]
/** Stat, media, channel and dial exist only on the example page so far. The program doesn't know them yet. */
export type Kind = 'button' | 'toggle' | 'slider' | 'clock' | 'folder' | 'stat' | 'media' | 'channel' | 'dial'
export type Gesture = 'tap' | 'hold' | 'up' | 'down'

/** Matches `Tile` in `src/deck.rs`, as `Page` does. */
export interface Tile {
  id: string
  kind: Kind
  label: string
  icon: string
  tone: Tone
  /** The ID of the action for each gesture. Only the PC knows what the action really does. */
  does: Partial<Record<Gesture, string>>
  inside?: Tile[]
}

export interface Page { id: string; name: string; icon: string; tiles: Tile[]; wide: Layout; tall: Layout }
export interface Action { name: string; /** Ask before doing it */ confirm?: boolean }
export interface Notice { text: string; state: 'running' | 'done' | 'failed' }

/** How an action went. `reason` fits on a tile, `more` is a whole sentence. */
export interface Outcome { ok: boolean; reason?: string; more?: string }

/** What the deck controls: the real PC, or the pretend one of the example page. */
export interface Pc {
  run(action: string, confirmed: boolean): Promise<Outcome>
  isOn(tile: Tile): boolean
  /** From 0 to 1 */
  value(tile: Tile): number
  setValue(tile: Tile, value: number): void
  /** The icon while a toggle is off, if it has its own. */
  iconWhenOff?(tile: Tile): string | undefined
  readonly mayEdit: boolean
  /** Asks the owner, at the PC, to allow editing. */
  askToEdit(): void
}

/** The same as in `src/deck.rs`. */
export const wide: Grid = { cols: 8, rows: 5 }
export const tall: Grid = { cols: 6, rows: 7 }

/** Smallest size that still makes sense. */
export const least = (kind: Kind) => ({ w: kind === 'media' ? 2 : 1, h: kind === 'slider' || kind === 'channel' ? 2 : 1 })

/** IDs are different within a page, also those inside a folder. */
const copyWithNewIds = (tile: Tile, id: string): Tile => ({
  ...tile,
  id,
  ...(tile.inside && { inside: tile.inside.map((t, n) => ({ ...t, id: `${id}-${n}` })) }),
})

export class Deck {
  pages = $state<Page[]>([])
  page = $state(0)
  tall = $state(false)
  editing = $state(false)
  chosen = $state<string | null>(null)
  folder = $state<Tile | null>(null)
  actions = $state.raw<Record<string, Action>>({})
  /** By the ID of the tile */
  notices = $state<Record<string, Notice>>({})
  /** A sentence below the pages */
  message = $state('')
  /** An action that needs a yes first */
  question = $state.raw<{ name: string; yes: () => void } | null>(null)
  /** Waiting until the owner allows editing on the PC */
  waiting = $state(false)
  private past = $state.raw<Page[][]>([])
  private timers = new Map<string, ReturnType<typeof setTimeout>>()

  constructor(readonly pc: Pc, readonly mixer = false) {}

  /** The mixer comes after the last page of tiles. */
  get onMixer() {
    return this.mixer && this.page === this.pages.length
  }
  get names() {
    const names = this.pages.map(({ id, name, icon }) => ({ id, name, icon }))
    return this.mixer ? [...names, { id: 'mixer', name: 'Mixer', icon: 'sliders-horizontal' }] : names
  }
  get grid() {
    return this.tall ? tall : wide
  }
  get current() {
    return this.pages[this.page]
  }
  get tile() {
    return this.current?.tiles.find((t) => t.id === this.chosen)
  }
  get canUndo() {
    return this.past.length > 0
  }

  layout(page: Page) {
    return this.tall ? page.tall : page.wide
  }
  setLayout(page: Page, layout: Layout) {
    if (this.tall) page.tall = layout
    else page.wide = layout
  }

  go(to: number) {
    this.page = Math.max(0, Math.min(this.names.length - 1, to))
    this.chosen = null
    this.folder = null
    if (this.onMixer) this.editing = false
  }

  /** Shows other pages, such as the ones that the PC just sent. */
  load(pages: Page[]) {
    this.pages = pages
    this.past = []
    this.go(this.page)
  }

  // ---- doing things

  async act(tile: Tile, gesture: Gesture, confirmed = false) {
    if (gesture === 'tap' && tile.kind === 'folder') {
      this.folder = tile
      return
    }
    const id = tile.does[gesture]
    const action = id === undefined ? undefined : this.actions[id]
    if (id === undefined || !action) return
    if (action.confirm && !confirmed) {
      this.question = { name: action.name, yes: () => void this.act(tile, gesture, true) }
      return
    }
    // A slider or a toggle shows by itself that it worked
    const quiet = tile.kind !== 'button' && tile.kind !== 'folder'
    if (!quiet) this.note(tile.id, { text: action.name, state: 'running' })
    const folder = this.folder
    const { ok, reason, more } = await this.pc.run(id, confirmed)
    if (ok && quiet) return
    this.note(tile.id, { text: ok ? action.name : (reason ?? 'It failed'), state: ok ? 'done' : 'failed' }, ok ? 1300 : 2600)
    if (more) this.say(more)
    // A folder has done its job when something in it worked. A failure stays, to be read.
    if (ok && folder?.inside?.some((t) => t.id === tile.id)) {
      setTimeout(() => {
        if (this.folder === folder) this.folder = null
      }, 500)
    }
  }

  private note(tile: string, notice: Notice, ms?: number) {
    clearTimeout(this.timers.get(tile))
    this.notices[tile] = notice
    if (ms) this.timers.set(tile, setTimeout(() => delete this.notices[tile], ms))
  }

  say(message: string) {
    clearTimeout(this.timers.get(''))
    this.message = message
    this.timers.set('', setTimeout(() => (this.message = ''), 7000))
  }

  /** The icon and words to show just now: the tile's own, or how its action is going. */
  shown(tile: Tile) {
    const notice = this.notices[tile.id]
    if (notice) return { icon: { running: 'circle-notch', done: 'check', failed: 'warning' }[notice.state], text: notice.text }
    return { icon: (!this.pc.isOn(tile) && this.pc.iconWhenOff?.(tile)) || tile.icon, text: tile.label }
  }

  // ---- editing

  /** Edits now, or asks for permission first. */
  startEditing() {
    if (this.onMixer || !this.current) return
    if (this.pc.mayEdit) return this.edit(true)
    this.waiting = true
    this.pc.askToEdit()
  }

  edit(on: boolean) {
    this.waiting = false
    this.editing = on && !this.onMixer
    this.chosen = null
    this.folder = null
    if (!on) this.past = []
  }

  /** Call before a change. Gives back a way to forget it, if nothing changed after all. */
  remember() {
    const before = this.past
    this.past = [...before.slice(-49), $state.snapshot(this.pages) as Page[]]
    return () => (this.past = before)
  }

  undo() {
    const last = this.past.at(-1)
    if (!last) return
    this.pages = last
    this.past = this.past.slice(0, -1)
    if (!this.tile) this.chosen = null
  }

  /** Moves or resizes. Says whether it fits. */
  put(id: string, spot: Spot, from: Layout) {
    const page = this.current
    const layout = page && arrange(from, id, spot, this.grid)
    if (layout) this.setLayout(page, layout)
    return Boolean(layout)
  }

  resize(id: string, w: number, h: number) {
    const page = this.current
    if (!page) return false
    const from = this.layout(page)
    const old = from[id]!
    const spot = { x: Math.min(old.x, this.grid.cols - w), y: Math.min(old.y, this.grid.rows - h), w, h }
    const forget = this.remember()
    const fits = spot.x >= 0 && spot.y >= 0 && this.put(id, spot, from)
    if (!fits) forget()
    return fits
  }

  /** Adds a copy, or a new empty button. Says whether there was room. */
  add(copyOf?: Tile) {
    const page = this.current
    if (!page) return false
    const id = `new${Date.now()}`
    const tile: Tile = copyOf
      ? copyWithNewIds($state.snapshot(copyOf) as Tile, id)
      : { id, kind: 'button', label: 'New tile', icon: 'star', tone: 'plain', does: {} }
    const place = (layout: Layout, grid: Grid) => {
      const like = copyOf && layout[copyOf.id]
      return freeSpot(Object.values(layout), like?.w ?? 1, like?.h ?? 1, grid, like)
    }
    const [sideways, upright] = [place(page.wide, wide), place(page.tall, tall)]
    if (!sideways || !upright) return false
    this.remember()
    page.tiles.push(tile)
    page.wide[id] = sideways
    page.tall[id] = upright
    this.chosen = id
    return true
  }

  remove(id: string) {
    const page = this.current
    if (!page) return
    this.remember()
    page.tiles = page.tiles.filter((t) => t.id !== id)
    delete page.wide[id]
    delete page.tall[id]
    this.chosen = null
  }
}
