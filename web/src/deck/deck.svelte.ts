import { type Action, clip, type Content, needsYes } from './actions.ts'
import { arrange, freeSpot, type Grid, type Layout, pack, type Spot, tidy } from './layout.ts'
import type { Tools } from './tools.svelte.ts'
import { standard } from './wallpapers.ts'

export const tones = ['plain', 'coral', 'blue', 'violet', 'green', 'pink', 'teal'] as const
export type Tone = (typeof tones)[number]
/** Stat, media, channel and dial exist only on the example page so far. The program doesn't know them yet. */
export type Kind = 'button' | 'toggle' | 'slider' | 'clock' | 'folder' | 'stat' | 'media' | 'channel' | 'dial'
export type Gesture = 'tap' | 'hold' | 'up' | 'down'
/** What a tile is filled with: nothing but glass, its own colour, or its own picture. */
export type Background = 'glass' | 'colour' | 'picture'
/** How large the tiles of a page are. */
export type Size = 'large' | 'normal' | 'small'
/** One that comes with rustydeck, or the ID of the owner's own picture. */
export type Wallpaper = { ready: string } | { picture: string }

/** Matches `Tile` in `src/deck.rs`, as `Page` does. */
export interface Tile {
  id: string
  kind: Kind
  label: string
  icon: string
  /** The ID of the owner's own, in place of the icon */
  picture?: string
  tone: Tone
  background?: Background
  /** The ID of the action for each gesture. Only the PC knows what the action really does. */
  does: Partial<Record<Gesture, string>>
  inside?: Tile[]
}

export interface Page {
  id: string
  name: string
  icon: string
  size?: Size
  /** Missing if it is the same as the deck's */
  wallpaper?: Wallpaper
  tiles: Tile[]
  wide: Layout
  tall: Layout
}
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
  /** Missing on the example page, which then can't change what tiles do. */
  readonly tools?: Tools
}

/** The same as in `src/deck.rs`. */
export const grids: Record<Size, { wide: Grid; tall: Grid }> = {
  large: { wide: { cols: 6, rows: 4 }, tall: { cols: 4, rows: 6 } },
  normal: { wide: { cols: 8, rows: 5 }, tall: { cols: 6, rows: 7 } },
  small: { wide: { cols: 9, rows: 6 }, tall: { cols: 7, rows: 8 } },
}
export const { wide, tall } = grids.normal
export const mostPages = 20
export const mostInFolder = 9

/** Smallest size that still makes sense. */
export const least = (kind: Kind) => ({ w: kind === 'media' ? 2 : 1, h: kind === 'slider' || kind === 'channel' ? 2 : 1 })

export const newId = () => crypto.getRandomValues(new Uint32Array(2)).reduce((id, n) => id + n.toString(36), 'n')

/** IDs are different within a page, also those inside a folder. */
const copyWithNewIds = (tile: Tile, id: string): Tile => ({
  ...tile,
  id,
  ...(tile.inside && { inside: tile.inside.map((t, n) => ({ ...t, id: `${id}-${n}` })) }),
})

/** What is saved, and what Undo brings back. An action never changes, so the tiles alone say what they do. */
export interface Saved { pages: Page[]; wallpaper: Wallpaper }

export class Deck {
  pages = $state<Page[]>([])
  wallpaper = $state<Wallpaper>(standard)
  page = $state(0)
  tall = $state(false)
  editing = $state(false)
  chosen = $state<string | null>(null)
  /** The ID of the folder that is open */
  openFolder = $state<string | null>(null)
  /** The panel about the page or about the whole deck, while editing */
  panel = $state<'page' | 'deck' | null>(null)
  actions = $state.raw<Record<string, Action>>({})
  /** By the ID of the tile */
  notices = $state<Record<string, Notice>>({})
  /** A sentence below the pages */
  message = $state('')
  /** An action that needs a yes first */
  question = $state.raw<{ name: string; yes: () => void } | null>(null)
  /** Waiting until the owner allows editing on the PC */
  waiting = $state(false)
  /** What there was before each change, and the page that was in view */
  private past = $state.raw<(Saved & { page: number })[]>([])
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
  gridOf(page: Page | undefined) {
    return grids[page?.size ?? 'normal'][this.tall ? 'tall' : 'wide']
  }
  get grid() {
    return this.gridOf(this.current)
  }
  get current() {
    return this.pages[this.page]
  }
  get folder() {
    return this.current?.tiles.find((t) => t.id === this.openFolder)
  }
  get tile() {
    return (this.folder?.inside ?? this.current?.tiles)?.find((t) => t.id === this.chosen)
  }
  get saved(): Saved {
    return { pages: this.pages, wallpaper: this.wallpaper }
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
    this.openFolder = null
    if (this.onMixer) this.editing = false
  }

  /** Shows something else, such as what the PC just sent. */
  load({ pages, wallpaper }: Saved) {
    // Stays on the same page, also if there are more before it now
    const now = pages.findIndex((p) => p.id === this.current?.id)
    this.pages = pages
    this.wallpaper = wallpaper
    this.past = []
    this.go(now < 0 ? this.page : now)
  }

  // ---- doing things

  async act(tile: Tile, gesture: Gesture, confirmed = false) {
    if (gesture === 'tap' && tile.kind === 'folder') {
      this.openFolder = tile.id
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
    const folder = this.openFolder
    const { ok, reason, more } = await this.pc.run(id, confirmed)
    if (ok && quiet) return
    this.note(tile.id, { text: ok ? action.name : (reason ?? 'It failed'), state: ok ? 'done' : 'failed' }, ok ? 1300 : 2600)
    if (more) this.say(more)
    // A folder has done its job when something in it worked. A failure stays, to be read.
    if (ok && folder !== null) {
      setTimeout(() => {
        if (this.openFolder === folder && !this.editing) this.openFolder = null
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
    this.openFolder = null
    this.panel = null
    if (!on) this.past = []
  }

  choose(id: string | null) {
    this.chosen = id
    if (id) this.panel = null
  }

  /** Call before a change. Gives back a way to forget it, if nothing changed after all. */
  remember() {
    const before = this.past
    this.past = [...before.slice(-49), { ...($state.snapshot(this.saved) as Saved), page: this.page }]
    return () => (this.past = before)
  }

  undo() {
    const last = this.past.at(-1)
    if (!last) return
    this.pages = last.pages
    this.wallpaper = last.wallpaper
    this.past = this.past.slice(0, -1)
    // Where the change was made, to see that it is gone
    this.page = last.page
    if (!this.folder) this.openFolder = null
    if (!this.tile) this.chosen = null
  }

  setWallpaper(wallpaper: Wallpaper) {
    this.remember()
    this.wallpaper = wallpaper
  }

  /** Gives a gesture something else to do, or nothing. Always a new action, so that Undo only has to look at the tiles. */
  setDeed(tile: Tile, gesture: Gesture, content: Content | null, name = '') {
    this.remember()
    if (content) tile.does[gesture] = this.addAction(content, name)
    else delete tile.does[gesture]
  }

  private addAction(content: Content, name: string) {
    const id = newId()
    this.actions = { ...this.actions, [id]: { name: clip(name), confirm: needsYes(content), ...content } }
    return id
  }

  /** What an action does, if the PC has told. */
  content(id: string | undefined): Content | undefined {
    const action = id === undefined ? undefined : this.actions[id]
    if (!action?.do) return undefined
    const { name: _name, confirm: _confirm, ...content } = $state.snapshot(action)
    return content as Content
  }

  // ---- tiles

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

  /** Where a tile of this size could go, sideways and upright. Nothing if it is full. */
  private room(page: Page, w: number, h: number, like?: string) {
    const place = (layout: Layout, grid: Grid) => {
      const near = like === undefined ? undefined : layout[like]
      return freeSpot(Object.values(layout), near?.w ?? w, near?.h ?? h, grid, near)
    }
    const grid = grids[page.size ?? 'normal']
    const [sideways, upright] = [place(page.wide, grid.wide), place(page.tall, grid.tall)]
    return sideways && upright && { sideways, upright }
  }

  hasRoom(kind: Kind) {
    if (this.folder) return kind === 'button' && (this.folder.inside?.length ?? 0) < mostInFolder
    const { w, h } = least(kind)
    return Boolean(this.current && this.room(this.current, w, h))
  }

  /** Adds a tile to the page or to the open folder, and chooses it. Says whether there was room. */
  add(made: Partial<Tile> & { kind: Kind }, does?: { content: Content; name: string }) {
    const tile: Tile = { icon: 'star', label: 'New tile', tone: 'plain', does: {}, ...made, id: newId() }
    if (!this.insert(tile)) return false
    if (does) tile.does = { tap: this.addAction(does.content, does.name) }
    this.chosen = tile.id
    return true
  }

  duplicate(tile: Tile) {
    const copy = copyWithNewIds($state.snapshot(tile) as Tile, newId())
    if (!this.insert(copy, tile.id)) return false
    this.chosen = copy.id
    return true
  }

  private insert(tile: Tile, like?: string) {
    const page = this.current
    const folder = this.folder
    if (!page) return false
    if (folder) {
      if (!this.hasRoom(tile.kind)) return false
      this.remember()
      const at = folder.inside!.findIndex((t) => t.id === like)
      folder.inside!.splice(at < 0 ? folder.inside!.length : at + 1, 0, tile)
      return true
    }
    const { w, h } = least(tile.kind)
    const room = this.room(page, w, h, like)
    if (!room) return false
    this.remember()
    page.tiles.push(tile)
    page.wide[tile.id] = room.sideways
    page.tall[tile.id] = room.upright
    return true
  }

  remove(id: string) {
    this.remember()
    this.take(id)
    this.chosen = null
  }

  private take(id: string) {
    const page = this.current
    if (!page) return
    if (this.folder) {
      this.folder.inside = this.folder.inside!.filter((t) => t.id !== id)
      return
    }
    page.tiles = page.tiles.filter((t) => t.id !== id)
    delete page.wide[id]
    delete page.tall[id]
  }

  /** The folders on this page that a button could go into. */
  foldersFor(tile: Tile) {
    if (tile.kind !== 'button' || this.folder) return []
    return this.current!.tiles.filter((t) => t.kind === 'folder' && (t.inside?.length ?? 0) < mostInFolder)
  }

  moveInto(folder: Tile) {
    const tile = this.tile && ($state.snapshot(this.tile) as Tile)
    if (!tile) return
    this.remember()
    this.take(tile.id)
    folder.inside = [...(folder.inside ?? []), tile]
    this.chosen = null
  }

  /** Puts a tile from the open folder on the page. Says whether there was room. */
  takeOut() {
    const page = this.current
    const tile = this.tile && ($state.snapshot(this.tile) as Tile)
    const room = page && this.room(page, 1, 1)
    if (!tile || !room) return false
    this.remember()
    this.take(tile.id)
    page.tiles.push(tile)
    page.wide[tile.id] = room.sideways
    page.tall[tile.id] = room.upright
    this.openFolder = null
    this.chosen = tile.id
    return true
  }

  /** Changes the order in the open folder. */
  reorder(id: string, to: number) {
    const inside = this.folder?.inside
    const from = inside?.findIndex((t) => t.id === id) ?? -1
    if (!inside || from < 0 || to === from || to < 0 || to >= inside.length) return
    inside.splice(to, 0, ...inside.splice(from, 1))
  }

  // ---- pages

  /** Adds pages after this one, and goes to the first of them. Says whether there was room. */
  addPages(pages: Page[], actions: Record<string, Action> = {}) {
    if (!pages.length || this.pages.length + pages.length > mostPages) return false
    this.remember()
    this.actions = { ...this.actions, ...actions }
    this.pages.splice(this.page + 1, 0, ...pages)
    this.go(this.page + 1)
    return true
  }

  duplicatePage() {
    const copy = $state.snapshot(this.current) as Page
    return this.addPages([{ ...copy, id: newId() }])
  }

  /** The last page stays. */
  removePage() {
    if (this.pages.length < 2) return
    this.remember()
    this.pages.splice(this.page, 1)
    this.go(Math.min(this.page, this.pages.length - 1))
  }

  movePage(by: -1 | 1) {
    const to = this.page + by
    if (to < 0 || to >= this.pages.length) return
    this.remember()
    this.pages.splice(to, 0, ...this.pages.splice(this.page, 1))
    this.page = to
  }

  /** Says whether all tiles still fit. */
  setSize(size: Size) {
    const page = this.current
    if (!page) return false
    const grid = grids[size]
    // Everything stays where it is, if it can
    const fit = (layout: Layout, grid: Grid) => {
      const now = $state.snapshot(layout)
      return tidy(now, grid) ? now : pack(now, grid)
    }
    const [sideways, upright] = [fit(page.wide, grid.wide), fit(page.tall, grid.tall)]
    if (!sideways || !upright) return false
    this.remember()
    Object.assign(page, { size, wide: sideways, tall: upright })
    return true
  }
}
