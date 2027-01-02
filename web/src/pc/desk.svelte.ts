// What the window on the PC shows just now, and what its menus and keys do.
import type { Deed } from '../deck/actions.ts'
import type { Gauge } from '../deck/gauges.ts'
import type { Remote } from '../deck/remote.svelte.ts'
import { type Deck, type Gesture, mostPages, type Page, type Tile } from '../deck/deck.svelte.ts'

/** A dialog that is open */
export type Asking =
  | { what: 'new'; deed: Deed }
  | { what: 'deed'; gesture: Gesture }
  | { what: 'icon' | 'page-icon' | 'add-page' | 'link' }
  | { what: 'export'; pages: Page[] }
  | { what: 'import'; file: File }
  | { what: 'once'; about: string[] }

export interface Entry { name: string; icon: string; keys?: string; run: () => void; off?: boolean; danger?: boolean }

const onMixer = 'The mixer fills this page. Put tiles on another one.'
const noRoom = 'There is no room for it here. Make another tile smaller, or choose smaller tiles for this page.'

/** The owner can't choose what these do when they are tapped or held. */
export const onlyShows = ({ kind }: Tile) => kind === 'clock' || kind === 'stat' || kind === 'media' || kind === 'voice' || kind === 'channel'

export class Desk {
  view = $state<'deck' | 'ipads' | 'settings'>('deck')
  upright = $state(false)
  asking = $state.raw<Asking | null>(null)
  /** Nothing between two entries is a line */
  menu = $state.raw<{ x: number; y: number; entries: (Entry | null)[] } | null>(null)

  constructor(readonly deck: Deck, private readonly remote: Remote) {}

  /** Measures these on the PC too, until the function that it gives back is called. */
  measure(gauges: Gauge[]) {
    this.remote.alsoWatched = gauges
    return () => (this.remote.alsoWatched = [])
  }
  /** Whether this PC tells it. Nothing while that isn't known yet. */
  tells(gauge: Gauge) {
    const last = this.remote.stats.last(gauge)
    return last === undefined ? undefined : last !== null
  }

  /** Says so when something didn't fit. */
  room(fits: boolean) {
    if (!fits) this.deck.say(this.deck.current?.mixer ? onMixer : noRoom)
    return fits
  }

  // ---- what menus, keys and buttons have in common

  cut() {
    if (!this.deck.tile) return
    this.deck.copy(this.deck.tile)
    this.remove()
  }
  copy() {
    if (this.deck.tile) this.deck.copy(this.deck.tile)
  }
  paste() {
    if (this.deck.canPaste) this.room(this.deck.paste())
  }
  duplicate() {
    if (this.deck.tile) this.room(this.deck.duplicate(this.deck.tile))
  }
  remove() {
    if (this.deck.tile) this.deck.remove(this.deck.tile.id)
  }
  openFolder(tile: Tile) {
    this.deck.openFolder = tile.id
    this.deck.choose(null)
  }
  /** What a double click does: opens a folder, or asks what the tile should do. */
  open(tile: Tile) {
    if (tile.kind === 'folder') this.openFolder(tile)
    else if (!onlyShows(tile)) this.asking = { what: 'deed', gesture: tile.kind === 'toggle' ? 'hold' : 'tap' }
  }
  goTo(page: number) {
    this.view = 'deck'
    this.deck.go(page)
  }
  rename() {
    const name = document.querySelector<HTMLInputElement>('.panel input')
    name?.focus()
    name?.select()
  }

  // ---- menus

  private show(e: MouseEvent, entries: (Entry | null)[]) {
    e.preventDefault()
    // A line never comes first or last, or twice
    const lines = entries.filter((entry, i) => entry || (i > 0 && entries[i - 1]))
    while (lines.at(-1) === null) lines.pop()
    // With the keyboard's menu key there is no place on the screen
    const box = (e.target as Element).getBoundingClientRect()
    const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: box.x + 20, y: box.y + 20 }
    this.menu = { ...at, entries: lines }
  }

  tileMenu(e: MouseEvent, tile?: Tile) {
    const { deck } = this
    deck.choose(tile?.id ?? null)
    const paste: Entry = { name: 'Paste', icon: 'clipboard', keys: 'Ctrl+V', off: !deck.canPaste, run: () => this.paste() }
    if (!tile) {
      return this.show(e, [
        paste,
        null,
        { name: 'Undo', icon: 'arrow-u-up-left', keys: 'Ctrl+Z', off: !deck.canUndo, run: () => deck.undo() },
        { name: 'Redo', icon: 'arrow-u-up-right', keys: 'Ctrl+Y', off: !deck.canRedo, run: () => deck.redo() },
      ])
    }
    const plain = tile.kind === 'button' || tile.kind === 'folder' || tile.kind === 'toggle'
    this.show(e, [
      ...(tile.kind === 'folder' ? [{ name: 'Open the folder', icon: 'folder-open', run: () => this.openFolder(tile) }] : []),
      ...(onlyShows(tile) || tile.kind === 'folder' ? [] : [{ name: 'What it does…', icon: 'pencil-simple', run: () => this.open(tile) }]),
      ...(plain ? [{ name: 'Change the icon…', icon: 'image', run: () => void (this.asking = { what: 'icon' }) }] : []),
      null,
      { name: 'Cut', icon: 'scissors', keys: 'Ctrl+X', run: () => this.cut() },
      { name: 'Copy', icon: 'copy', keys: 'Ctrl+C', run: () => this.copy() },
      paste,
      { name: 'Duplicate', icon: 'copy', keys: 'Ctrl+D', run: () => this.duplicate() },
      null,
      ...deck.foldersFor(tile).map((folder) => ({ name: `Move into “${folder.label}”`, icon: 'folder-simple-plus', run: () => deck.moveInto(folder) })),
      ...(deck.folder ? [{ name: 'Take out of the folder', icon: 'sign-out', run: () => void this.room(deck.takeOut()) }] : []),
      null,
      { name: 'Delete', icon: 'trash', keys: 'Delete', danger: true, run: () => this.remove() },
    ])
  }

  pageMenu(e: MouseEvent, n: number) {
    const { deck } = this
    this.goTo(n)
    const last = deck.pages.length - 1
    this.show(e, [
      { name: 'Rename', icon: 'pencil-simple', keys: 'F2', run: () => this.rename() },
      { name: 'Duplicate', icon: 'copy', off: deck.pages.length >= mostPages, run: () => void deck.duplicatePage() },
      { name: 'Export…', icon: 'download-simple', run: () => this.exportPage() },
      null,
      { name: 'Move up', icon: 'caret-up', off: n === 0, run: () => deck.movePage(n - 1) },
      { name: 'Move down', icon: 'caret-down', off: n === last, run: () => deck.movePage(n + 1) },
      null,
      { name: 'Delete', icon: 'trash', danger: true, off: last === 0, run: () => deck.removePage() },
    ])
  }

  exportPage() {
    this.asking = { what: 'export', pages: [$state.snapshot(this.deck.current) as Page] }
  }

  // ---- the keyboard

  /** Keys for the whole window. Fields and dialogs keep theirs. */
  key(e: KeyboardEvent) {
    const { deck } = this
    if (this.asking || this.menu) return
    const field = (e.target as Element).closest?.<HTMLElement>('input, textarea, select, dialog')
    if (field) return e.key === 'Escape' ? field.blur() : undefined
    const key = e.key.toLowerCase()
    const ctrl = (e.ctrlKey || e.metaKey) && !e.altKey
    const everywhere: Record<string, () => void> = { z: () => (e.shiftKey ? deck.redo() : deck.undo()), y: () => deck.redo() }
    const arrows: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }
    let run: (() => void) | undefined
    if (this.view !== 'deck') run = ctrl ? everywhere[key] : undefined
    else if (ctrl) run = { ...everywhere, x: () => this.cut(), c: () => this.copy(), v: () => this.paste(), d: () => this.duplicate() }[key]
    else if (deck.tile && arrows[key]) run = () => void deck.nudge(...arrows[key]!, e.shiftKey)
    else {
      run = {
        delete: () => this.remove(),
        backspace: () => this.remove(),
        f2: () => this.rename(),
        pageup: () => deck.go(deck.page - 1),
        pagedown: () => deck.go(deck.page + 1),
        escape: () => (deck.chosen ? deck.choose(null) : (deck.openFolder = null)),
      }[key]
    }
    if (!run) return
    e.preventDefault()
    run()
  }
}
