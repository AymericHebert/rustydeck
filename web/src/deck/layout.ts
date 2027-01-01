// Where tiles go. Pure, so that it can be tested without a browser.

export interface Spot { x: number; y: number; w: number; h: number }
export interface Grid { cols: number; rows: number }
export type Layout = Record<string, Spot>

const overlap = (a: Spot, b: Spot) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const inside = (s: Spot, grid: Grid) => s.x >= 0 && s.y >= 0 && s.x + s.w <= grid.cols && s.y + s.h <= grid.rows

/** The free place of this size nearest to `near`, or the first one in reading order. */
export function freeSpot(taken: Spot[], w: number, h: number, grid: Grid, near?: Spot): Spot | null {
  let best: Spot | null = null
  let shortest = Infinity
  for (let y = 0; y + h <= grid.rows; y++) {
    for (let x = 0; x + w <= grid.cols; x++) {
      const spot = { x, y, w, h }
      if (taken.some((t) => overlap(t, spot))) continue
      const distance = near ? Math.hypot(x - near.x, y - near.y) : 0
      if (distance < shortest) [best, shortest] = [spot, distance]
    }
  }
  return best
}

/** Puts one tile at `spot`. Tiles in the way move to the nearest free place. Null if they don't all fit. */
export function arrange(layout: Layout, id: string, spot: Spot, grid: Grid): Layout | null {
  if (!inside(spot, grid)) return null
  const moved: Layout = { [id]: spot }
  const inTheWay: [string, Spot][] = []
  for (const [other, place] of Object.entries(layout)) {
    if (other === id) continue
    if (overlap(place, spot)) inTheWay.push([other, place])
    else moved[other] = place
  }
  // Large ones first, because they have the fewest places to go
  for (const [other, place] of inTheWay.sort(([, a], [, b]) => b.w * b.h - a.w * a.h)) {
    const free = freeSpot(Object.values(moved), place.w, place.h, grid, place)
    if (!free) return null
    moved[other] = free
  }
  return moved
}

/** The same tiles in a grid of another shape, for when the iPad is turned. Keeps the reading order where it can. */
export function pack(layout: Layout, grid: Grid): Layout | null {
  const tiles = Object.entries(layout).sort(([, a], [, b]) => a.y - b.y || a.x - b.x)
  const bySize = tiles.toSorted(([, a], [, b]) => b.w * b.h - a.w * a.h)
  for (const order of [tiles, bySize]) {
    const packed: Layout = {}
    const fits = order.every(([id, { w, h }]) => {
      const free = freeSpot(Object.values(packed), Math.min(w, grid.cols), Math.min(h, grid.rows), grid)
      if (free) packed[id] = free
      return free
    })
    if (fits) return packed
  }
  return null
}

/** True when nothing overlaps or sticks out. */
export const tidy = (layout: Layout, grid: Grid) => {
  const spots = Object.values(layout)
  return spots.every((a, i) => inside(a, grid) && spots.every((b, j) => i === j || !overlap(a, b)))
}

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
