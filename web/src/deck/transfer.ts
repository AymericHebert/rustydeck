// Exported pages: one file with the pages, what their tiles do, and their pictures. Matches `Exported` in `src/edit.rs`.
import { type Action, explain, needsYes } from './actions.ts'
import type { Deck, Gesture, Page, Tile } from './deck.svelte.ts'

const VERSION = 2

const asText = (blob: Blob) =>
  new Promise<string>((done, fail) => {
    const reader = new FileReader()
    reader.onload = () => done((reader.result as string).split(',')[1]!)
    reader.onerror = () => fail(new Error('A picture could not be read.'))
    reader.readAsDataURL(blob)
  })

export const everyTile = (pages: Page[]) => pages.flatMap((p) => p.tiles).flatMap((t) => [t, ...(t.inside ?? [])])

export async function exportPages(deck: Deck, pages: Page[]): Promise<File> {
  const tiles = everyTile(pages)
  const ids = new Set([...tiles.map((t) => t.picture), ...pages.map((p) => p.wallpaper && 'picture' in p.wallpaper && p.wallpaper.picture)])
  const pictures: Record<string, string> = {}
  for (const id of ids) {
    const blob = id ? await deck.pc.tools?.picture(id) : undefined
    if (id && blob) pictures[id] = await asText(blob)
  }
  const actions = Object.fromEntries(tiles.flatMap((t) => Object.values(t.does)).map((id) => [id, deck.actions[id]]))
  const name = pages.length === 1 ? pages[0]!.name : 'all pages'
  const safe = name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'page'
  return new File([JSON.stringify({ rustydeck: VERSION, pages, actions, pictures }, null, 1)], `rustydeck ${safe}.json`, { type: 'application/json' })
}

/** The iPad's Share window can save to Files. On a PC, the browser saves it to Downloads. */
export async function save(file: File) {
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
  }
  const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
}

const gestures: Record<Gesture, string> = { tap: 'Tap', hold: 'Hold', up: 'Swipe up', down: 'Swipe down' }

/** What the tiles of a page really do, for the owner to read before it can happen. */
export function inspect(page: Page, actions: Record<string, Action>) {
  const about = (tile: Tile) =>
    (Object.keys(gestures) as Gesture[]).filter((g) => tile.does[g]).map((gesture) => {
      const action = actions[tile.does[gesture]!]
      return { gesture: gestures[gesture], lines: action?.do ? explain(action) : ['Something unknown'] }
    })
  return everyTile([page]).map((tile) => ({ id: tile.id, label: tile.label || 'No name', does: about(tile) })).filter((t) => t.does.length)
}

export const withQuestions = (actions: Record<string, Action>): Record<string, Action> =>
  Object.fromEntries(Object.entries(actions).map(([id, a]) => [id, { ...a, confirm: Boolean(a.do && needsYes(a)) }]))

/** Pages that look the same, but do nothing. */
export const harmless = (pages: Page[]) => {
  const empty = (tile: Tile): Tile => ({ ...tile, does: {}, ...(tile.inside && { inside: tile.inside.map(empty) }) })
  return pages.map((p) => ({ ...p, tiles: p.tiles.map(empty) }))
}
