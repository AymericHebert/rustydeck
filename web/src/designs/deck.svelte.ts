import { arrange, freeSpot, type Grid, type Layout, pack, type Spot } from './layout.ts'
import { type Gauge, gauges, MIC, pc } from './pc.svelte.ts'

export const tones = ['plain', 'coral', 'blue', 'violet', 'green', 'pink', 'teal'] as const
export type Tone = (typeof tones)[number]
export type Kind = 'button' | 'toggle' | 'slider' | 'dial' | 'stat' | 'media' | 'clock' | 'channel' | 'folder'
export type Gesture = 'tap' | 'hold' | 'up' | 'down'

export interface Tile {
  id: string
  kind: Kind
  label: string
  icon: string
  tone: Tone
  /** What each gesture does, in words. A prototype only says it. */
  does: Partial<Record<Gesture, string>>
  /** Shown instead of success, to see what a failure looks like. */
  fails?: string
  gauge?: Gauge
  channel?: number
  inside?: Tile[]
}

export interface Page { name: string; icon: string; tiles: Tile[]; wide: Layout; tall: Layout }
export interface Notice { tile: string; text: string; state: 'running' | 'done' | 'failed' }

const button = (id: string, label: string, icon: string, tone: Tone, tap: string, more: Partial<Tile> = {}): Tile =>
  ({ id, kind: 'button', label, icon, tone, ...more, does: { tap, ...more.does } })

const catalog: Tile[] = [
  button('discord', 'Discord', 'discord-logo', 'blue', 'Open Discord', { does: { hold: 'Restart Discord', up: 'Mute in Discord', down: 'Deafen in Discord' } }),
  button('steam', 'Steam', 'steam-logo', 'plain', 'Open Steam'),
  button('spotify', 'Spotify', 'spotify-logo', 'green', 'Open Spotify', { does: { up: 'Next song', down: 'Previous song' } }),
  button('firefox', 'Browser', 'globe', 'plain', 'Open browser', { does: { hold: 'Private window' } }),
  button('files', 'Downloads', 'folder', 'plain', 'Open Downloads'),
  button('terminal', 'Terminal', 'terminal-window', 'plain', 'Open Terminal'),
  button('screenshot', 'Screenshot', 'camera', 'plain', 'Take screenshot', { does: { hold: 'Record screen' } }),
  button('copy', 'Copy', 'copy', 'plain', 'Copy'),
  button('paste', 'Paste', 'clipboard', 'plain', 'Paste'),
  button('desktop', 'Desktop', 'desktop', 'plain', 'Show desktop'),
  button('lock', 'Lock PC', 'lock', 'plain', 'Lock PC'),
  button('clip', 'Save clip', 'film-strip', 'coral', 'Save last 30 s', { does: { hold: 'Save last 2 min' } }),
  button('backup', 'Backup', 'hard-drives', 'plain', 'Back up', { fails: 'No drive found' }),
  button('buy', 'Buy rifle', 'crosshair', 'plain', 'Buy rifle', { does: { up: 'Buy armour', down: 'Buy grenades' } }),
  button('timer', 'Bomb timer', 'timer', 'pink', 'Start timer'),
  { id: 'mic', kind: 'toggle', label: 'Mic', icon: 'microphone', tone: 'pink', does: { tap: 'Mute or unmute' } },
  { id: 'quiet', kind: 'toggle', label: 'Quiet', icon: 'moon', tone: 'violet', does: { tap: 'Do not disturb' } },
  { id: 'light', kind: 'dial', label: 'Desk light', icon: 'lightbulb', tone: 'coral', does: { tap: 'Light on or off' } },
  { id: 'volume', kind: 'slider', label: 'Volume', icon: 'speaker-high', tone: 'teal', does: { tap: 'Mute or unmute' } },
  { id: 'cpu', kind: 'stat', label: 'CPU', icon: 'cpu', tone: 'blue', gauge: 'cpu', does: {} },
  { id: 'gpu', kind: 'stat', label: 'GPU', icon: 'graphics-card', tone: 'green', gauge: 'gpu', does: {} },
  { id: 'temperature', kind: 'stat', label: 'GPU temp', icon: 'thermometer', tone: 'coral', gauge: 'temperature', does: {} },
  { id: 'frames', kind: 'stat', label: 'Frames', icon: 'chart-line', tone: 'green', gauge: 'frames', does: {} },
  { id: 'media', kind: 'media', label: 'Now playing', icon: 'music-notes', tone: 'plain', does: {} },
  { id: 'clock', kind: 'clock', label: 'Clock', icon: 'clock', tone: 'plain', does: {} },
  { id: 'game', kind: 'channel', label: 'Game', icon: 'game-controller', tone: 'coral', channel: 0, does: { tap: 'Mute or unmute' } },
  { id: 'chat', kind: 'channel', label: 'Chat', icon: 'chat-circle', tone: 'blue', channel: 1, does: { tap: 'Mute or unmute' } },
  {
    id: 'games', kind: 'folder', label: 'Games', icon: 'game-controller', tone: 'violet', does: { tap: 'Open folder' },
    inside: [
      button('g1', 'Counter-Strike', 'crosshair', 'coral', 'Start game'),
      button('g2', 'Space sim', 'rocket', 'blue', 'Start game'),
      button('g3', 'Racing', 'flag-checkered', 'plain', 'Start game'),
      button('g4', 'Co-op', 'users', 'green', 'Start game'),
      button('g5', 'Puzzle', 'puzzle-piece', 'plain', 'Start game'),
      button('g6', 'Steam', 'steam-logo', 'plain', 'Open Steam'),
    ],
  },
]

/** One page from a drawing: every letter pair is a tile's code, and a tile covers all the cells with its code. */
export function draw(rows: string[], codes: Record<string, string>): Layout {
  const layout: Layout = {}
  for (const [y, row] of rows.entries()) {
    for (const [x, code] of row.trim().split(/\s+/).entries()) {
      const id = codes[code]
      if (!id) continue
      const spot = (layout[id] ??= { x, y, w: 1, h: 1 })
      spot.w = Math.max(spot.w, x - spot.x + 1)
      spot.h = Math.max(spot.h, y - spot.y + 1)
    }
  }
  return layout
}

export interface Plan { wide: Grid; tall: Grid; desk: Layout; game: Layout }

/** Smallest size that still makes sense. */
export const least = (kind: Kind) => ({ w: kind === 'media' ? 2 : 1, h: kind === 'slider' || kind === 'channel' ? 2 : 1 })

export class Deck {
  pages = $state<Page[]>([])
  page = $state(0)
  tall = $state(false)
  editing = $state(false)
  chosen = $state<string | null>(null)
  folder = $state<Tile | null>(null)
  notice = $state<Notice | null>(null)
  /** The control under a finger, for designs that show it larger. */
  touched = $state<{ label: string; value: string; tone: Tone } | null>(null)
  private past = $state.raw<Page[][]>([])
  private timer: ReturnType<typeof setTimeout> | undefined

  constructor(readonly plan: Plan) {
    const page = (name: string, icon: string, wide: Layout): Page => ({
      name,
      icon,
      tiles: Object.keys(wide).map((id) => structuredClone(catalog.find((t) => t.id === id)!)),
      wide,
      tall: pack(wide, plan.tall) ?? {},
    })
    this.pages = [page('Desk', 'squares-four', plan.desk), page('Game', 'game-controller', plan.game)]
  }

  /** The mixer comes after the last page of tiles. */
  get onMixer() {
    return this.page === this.pages.length
  }
  get names() {
    return [...this.pages.map((p) => ({ name: p.name, icon: p.icon })), { name: 'Mixer', icon: 'sliders-horizontal' }]
  }
  get grid() {
    return this.tall ? this.plan.tall : this.plan.wide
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
    this.page = Math.min(this.pages.length, Math.max(0, to))
    this.chosen = null
    this.folder = null
    if (this.onMixer) this.editing = false
  }

  // ---- doing things

  act(tile: Tile, gesture: Gesture) {
    const text = tile.does[gesture]
    if (!text) return
    if (gesture === 'tap') {
      if (tile.kind === 'folder') return void (this.folder = tile)
      if (tile.id === 'mic') return this.flip(pc.channels[MIC]!)
      if (tile.id === 'volume') return this.flip(pc.master)
      if (tile.channel !== undefined) return this.flip(pc.channels[tile.channel]!)
      if (tile.id === 'light') return void (pc.light.on = !pc.light.on)
      if (tile.id === 'quiet') return void (pc.quiet = !pc.quiet)
    }
    if (tile.id === 'spotify' && gesture !== 'tap') pc.skip(gesture === 'up' ? 1 : -1)
    clearTimeout(this.timer)
    this.notice = { tile: tile.id, text, state: 'running' }
    this.timer = setTimeout(() => {
      this.notice = { tile: tile.id, text: tile.fails ?? text, state: tile.fails ? 'failed' : 'done' }
      this.timer = setTimeout(() => (this.notice = null), tile.fails ? 2600 : 1300)
    }, 450)
  }

  private flip(what: { muted: boolean }) {
    what.muted = !what.muted
  }

  /** The icon and words to show just now: the tile's own, or how its action is going. */
  shown(tile: Tile) {
    const notice = this.notice?.tile === tile.id ? this.notice : null
    if (!notice) return { icon: tile.id === 'mic' && !this.isOn(tile) ? 'microphone-slash' : tile.icon, text: tile.label }
    return { icon: { running: 'circle-notch', done: 'check', failed: 'warning' }[notice.state], text: notice.text }
  }

  /** Whether a toggle is on. */
  isOn(tile: Tile) {
    if (tile.id === 'mic') return !pc.channels[MIC]!.muted
    if (tile.id === 'quiet') return pc.quiet
    if (tile.id === 'light') return pc.light.on
    if (tile.id === 'volume') return !pc.master.muted
    if (tile.channel !== undefined) return !pc.channels[tile.channel]!.muted
    return false
  }

  value(tile: Tile) {
    if (tile.channel !== undefined) return pc.channels[tile.channel]!.volume
    return tile.kind === 'dial' ? pc.light.level : pc.master.volume
  }

  setValue(tile: Tile, value: number) {
    if (tile.channel !== undefined) pc.channels[tile.channel]!.volume = value
    else if (tile.kind === 'dial') {
      pc.light.level = value
      pc.light.on = true
    } else pc.master.volume = value
  }

  // ---- editing

  edit(on: boolean) {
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
      ? { ...($state.snapshot(copyOf) as Tile), id }
      : button(id, 'New tile', 'star', 'plain', 'Nothing yet')
    const places = (['wide', 'tall'] as const).map((side) => {
      const like = copyOf && page[side][copyOf.id]
      return freeSpot(Object.values(page[side]), like?.w ?? 1, like?.h ?? 1, this.plan[side], like)
    })
    const [wide, tall] = places
    if (!wide || !tall) return false
    this.remember()
    page.tiles.push(tile)
    page.wide[id] = wide
    page.tall[id] = tall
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

export const readGauge = (gauge: Gauge) => ({ ...gauges[gauge], values: pc.stats[gauge], value: Math.round(pc.stats[gauge].at(-1)!) })
