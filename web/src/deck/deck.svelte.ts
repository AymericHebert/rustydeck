import { type Action, clip, type Content, needsYes } from './actions.ts'
import { type Gauge, limit, type Limits, type Look, type Measured, usual } from './gauges.ts'
import { arrange, freeSpot, type Grid, type Layout, pack, type Spot, tidy } from './layout.ts'
import type { Player } from './player.svelte.ts'
import { tones } from './tones.ts'
import type { Tools } from './tools.svelte.ts'
import type { Person, Voice, Wish } from './voice.ts'
import { standard } from './wallpapers.ts'

export { tones }
export type Tone = (typeof tones)[number]
/** Channel and dial exist only on the example page so far. The program doesn't know them yet. */
export type Kind = 'button' | 'toggle' | 'slider' | 'clock' | 'folder' | 'stat' | 'media' | 'voice' | 'channel' | 'dial'
export type Gesture = 'tap' | 'hold' | 'up' | 'down'
/** What a tile is filled with: nothing but glass, its own colour, or its own picture. */
export type Background = 'glass' | 'colour' | 'picture'
/** How large the tiles of a page are. */
export type Size = 'large' | 'normal' | 'small'
/** One that comes with rustydeck, or the ID of the owner's own picture. */
export type Wallpaper = { ready: string } | { picture: string }
export const themes = { system: 'System', light: 'Light', dark: 'Dark' }
/** Light or dark, on the iPad and in the window on the PC. `system` is as each of them has it. */
export type Theme = keyof typeof themes
/** How long a tile can be held until it counts, in seconds. The same as in `src/deck.rs`. */
export const holds = [1, 3, 5, 10]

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
  /** What a PC stat shows, the most important first */
  gauges?: Gauge[]
  /** How it shows that. Missing for Duo. */
  look?: Look
  /** Whether Duo also shows the last minute. It does, unless this is `false`. */
  graph?: boolean
  /** Whether a warm temperature turns orange, and a hot one red. It does, unless this is `false`. */
  heat?: boolean
}

export interface Page {
  id: string
  name: string
  icon: string
  size?: Size
  /** Missing if it is the same as the deck's */
  wallpaper?: Wallpaper
  /** Programs that bring up this page, such as `game.exe`. An iPad doesn't hear of them. */
  programs?: string[]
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
  /** For the tiles of kind `stat` */
  measured?(tile: Tile): Measured[]
  /** For the tiles of kind `media` */
  readonly player?: Player
  /** The call in Discord, until now unknown or not there on the example page */
  readonly voice?: Voice | null
  wish?(wish: Wish): Promise<Outcome>
  /** In percent */
  loudness?(person: Person): number
  setLoudness?(person: Person, volume: number): void
  /** Missing on the example page. An iPad uses only the pictures. */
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
export const mostPrograms = 20

/** Smallest size that still makes sense. */
export const least = (kind: Kind) => ({ w: kind === 'media' || kind === 'voice' ? 2 : 1, h: kind === 'slider' || kind === 'channel' ? 2 : 1 })

export const newId = () => crypto.getRandomValues(new Uint32Array(2)).reduce((id, n) => id + n.toString(36), 'n')

/** IDs are different within a page, also those inside a folder. */
const copyWithNewIds = (tile: Tile, id: string): Tile => ({
  ...tile,
  id,
  ...(tile.inside && { inside: tile.inside.map((t, n) => ({ ...t, id: `${id}-${n}` })) }),
})

/** What is saved, and what Undo brings back. An action never changes, so the tiles alone say what they do. */
export interface Saved { pages: Page[]; wallpaper: Wallpaper; theme: Theme; hold: number; limits: Limits }
/** Also where the change was made, to go back there. */
type Before = Saved & { page: number }

export class Deck {
  pages = $state<Page[]>([])
  wallpaper = $state<Wallpaper>(standard)
  theme = $state<Theme>('system')
  hold = $state(3)
  limits = $state.raw<Limits>(usual)
  page = $state(0)
  tall = $state(false)
  chosen = $state<string | null>(null)
  /** The ID of the folder that is open */
  openFolder = $state<string | null>(null)
  actions = $state.raw<Record<string, Action>>({})
  /** By the ID of the tile */
  notices = $state<Record<string, Notice>>({})
  /** A sentence below the pages */
  message = $state('')
  /** An action that needs a yes first */
  question = $state.raw<{ name: string; yes: () => void } | null>(null)
  /** Whether any page comes up by itself with its program */
  automatic = $state(false)
  /** The owner wants the page to stay. Changing it by hand still works. */
  locked = $state(false)
  /** How many fingers are on the iPad. Nothing moves by itself below them. */
  touching = $state(0)
  /** Called when the owner changes the page by hand */
  turned: (() => void) | undefined
  /** What there was before each change */
  private past = $state.raw<Before[]>([])
  /** What Undo took away */
  private future = $state.raw<Before[]>([])
  /** Copied with Ctrl+C, with everything that it does */
  private copied = $state.raw<{ tile: Tile; w: number; h: number } | null>(null)
  private timers = new Map<string, ReturnType<typeof setTimeout>>()

  /** `editing` is for the PC's own window: an iPad only uses the deck. */
  constructor(readonly pc: Pc, { mixer = false, editing = false } = {}) {
    this.mixer = mixer
    this.editing = editing
  }
  readonly mixer: boolean
  readonly editing: boolean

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
    return { pages: this.pages, wallpaper: this.wallpaper, theme: this.theme, hold: this.hold, limits: this.limits }
  }
  get canUndo() {
    return this.past.length > 0
  }
  get canRedo() {
    return this.future.length > 0
  }
  get canPaste() {
    return this.copied !== null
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
  }

  /** The owner goes to another page, with a swipe or in the dock. */
  turn(to: number) {
    const before = this.page
    this.go(to)
    if (this.page !== before) this.turned?.()
  }

  setLocked(locked: boolean) {
    this.locked = locked
    this.say(locked ? 'This page stays, whatever you open on the PC.' : 'Pages come up by themselves again.')
  }

  /** Shows something else, such as what the PC just sent. */
  load({ pages, wallpaper, theme, hold, limits }: Saved) {
    // Stays on the same page, also if there are more before it now
    const now = pages.findIndex((p) => p.id === this.current?.id)
    this.pages = pages
    this.wallpaper = wallpaper
    this.theme = theme
    this.hold = hold
    this.limits = limits
    this.past = []
    this.future = []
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
        if (this.openFolder === folder) this.openFolder = null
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

  choose(id: string | null) {
    this.chosen = id
  }

  private get before(): Before {
    return { ...($state.snapshot(this.saved) as Saved), page: this.page }
  }

  /** Call before a change. Gives back a way to forget it, if nothing changed after all. */
  remember() {
    const { past, future } = this
    this.past = [...past.slice(-49), this.before]
    this.future = []
    return () => {
      this.past = past
      this.future = future
    }
  }

  undo() {
    const last = this.past.at(-1)
    if (!last) return
    // The page with the change, for Redo
    this.future = [...this.future, { ...this.before, page: last.page }]
    this.past = this.past.slice(0, -1)
    this.show(last)
  }

  redo() {
    const next = this.future.at(-1)
    if (!next) return
    this.past = [...this.past, { ...this.before, page: next.page }]
    this.future = this.future.slice(0, -1)
    this.show(next)
  }

  private show({ pages, wallpaper, theme, hold, limits, page }: Before) {
    this.pages = pages
    this.wallpaper = wallpaper
    this.theme = theme
    this.hold = hold
    this.limits = limits
    // Where the change was made, to see it
    this.page = Math.min(page, pages.length - 1)
    if (!this.folder) this.openFolder = null
    if (!this.tile) this.chosen = null
  }

  setTheme(theme: Theme) {
    this.remember()
    this.theme = theme
  }

  setHold(seconds: number) {
    this.remember()
    this.hold = seconds
  }

  /** From how many degrees a part of the PC is orange or red. */
  setLimit(part: keyof Limits, which: 'warm' | 'hot', to: number) {
    const now = limit(this.limits[part], which, to)
    if (String(now) === String(this.limits[part])) return
    this.remember()
    this.limits = { ...this.limits, [part]: now }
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

  /** Adds a tile to the page or to the open folder, and chooses it. The first size with room counts. Says whether there was room. */
  add(made: Partial<Tile> & { kind: Kind }, does?: { content: Content; name: string }, sizes: [number, number][] = []) {
    const tile: Tile = { icon: 'star', label: 'New tile', tone: 'plain', does: {}, ...made, id: newId() }
    if (!sizes.some(([w, h]) => this.insert(tile, { w, h })) && !this.insert(tile)) return false
    if (does) tile.does = { tap: this.addAction(does.content, does.name) }
    this.chosen = tile.id
    return true
  }

  duplicate(tile: Tile) {
    const copy = copyWithNewIds($state.snapshot(tile) as Tile, newId())
    if (!this.insert(copy, { like: tile.id })) return false
    this.chosen = copy.id
    return true
  }

  copy(tile: Tile) {
    const spot = this.folder ? undefined : this.current && this.layout(this.current)[tile.id]
    this.copied = { tile: $state.snapshot(tile) as Tile, w: spot?.w ?? 1, h: spot?.h ?? 1 }
  }

  /** On the page in view, or in the open folder. Says whether there was room. */
  paste() {
    if (!this.copied) return false
    const { tile, w, h } = this.copied
    const copy = copyWithNewIds(tile, newId())
    // A smaller one is better than none
    if (!this.insert(copy, { w, h }) && !this.insert(copy)) return false
    this.chosen = copy.id
    return true
  }

  /** One place further, for the arrow keys. With `size`, the tile grows or shrinks instead. */
  nudge(dx: number, dy: number, size = false) {
    const { current: page, tile } = this
    const spot = page && tile && !this.folder && this.layout(page)[tile.id]
    if (!spot) return false
    const small = least(tile.kind)
    if (size) return spot.w + dx >= small.w && spot.h + dy >= small.h && spot.x + spot.w + dx <= this.grid.cols && spot.y + spot.h + dy <= this.grid.rows && this.resize(tile.id, spot.w + dx, spot.h + dy)
    const forget = this.remember()
    const fits = this.put(tile.id, { ...spot, x: spot.x + dx, y: spot.y + dy }, $state.snapshot(this.layout(page)))
    if (!fits) forget()
    return fits
  }

  private insert(tile: Tile, { like, ...size }: { like?: string; w?: number; h?: number } = {}) {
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
    const { w, h } = { ...least(tile.kind), ...size }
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

  /** A program brings up one page, so the others lose it. */
  linkProgram(file: string) {
    const page = this.current
    const same = (name: string) => name.toLowerCase() === file.toLowerCase()
    if (!page || page.programs?.some(same) || (page.programs?.length ?? 0) >= mostPrograms) return
    this.remember()
    for (const other of this.pages) this.without(other, same)
    page.programs = [...(page.programs ?? []), file]
  }

  unlinkProgram(file: string) {
    if (!this.current) return
    this.remember()
    this.without(this.current, (name) => name === file)
  }

  private without(page: Page, gone: (name: string) => boolean) {
    const left = page.programs?.filter((name) => !gone(name))
    if (left?.length) page.programs = left
    else delete page.programs
  }

  /** Adds pages after this one, and goes to the first of them. Says whether there was room. */
  addPages(pages: Page[], actions: Record<string, Action> = {}) {
    if (!pages.length || this.pages.length + pages.length > mostPages) return false
    this.remember()
    this.actions = { ...this.actions, ...actions }
    // A program that brings up a page here already keeps doing that
    const taken = new Set(this.pages.flatMap((p) => p.programs ?? []).map((name) => name.toLowerCase()))
    for (const page of pages) this.without(page, (name) => taken.has(name.toLowerCase()))
    this.pages.splice(this.page + 1, 0, ...pages)
    this.go(this.page + 1)
    return true
  }

  duplicatePage() {
    const copy = $state.snapshot(this.current) as Page
    // Two pages can't both come up by themselves
    delete copy.programs
    return this.addPages([{ ...copy, id: newId() }])
  }

  /** The last page stays. */
  removePage() {
    if (this.pages.length < 2) return
    this.remember()
    this.pages.splice(this.page, 1)
    this.go(Math.min(this.page, this.pages.length - 1))
  }

  movePage(to: number) {
    if (to < 0 || to >= this.pages.length || to === this.page) return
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
