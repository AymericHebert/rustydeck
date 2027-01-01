<script lang="ts">
  // The pages side by side, swiping between them, and moving and resizing tiles.
  import { type Snippet, untrack } from 'svelte'
  import { least, type Deck, type Page, type Tile as TileData } from './deck.svelte.ts'
  import Icon from './Icon.svelte'
  import type { Layout, Spot } from './layout.ts'
  import Tile from './Tile.svelte'
  import { direction, touch } from './touch.ts'

  interface Props {
    deck: Deck
    face: Snippet<[TileData]>
    mixer?: Snippet
  }
  const { deck, face, mixer }: Props = $props()

  // The same as in the CSS, in points
  const token = (name: string) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name))
  const gap = token('--gap')
  const pad = token('--pad')

  let width = $state(0)
  let height = $state(0)
  const cell = $derived({
    w: (width - 2 * pad - (deck.grid.cols - 1) * gap) / deck.grid.cols,
    h: (height - 2 * pad - (deck.grid.rows - 1) * gap) / deck.grid.rows,
  })
  const stepX = $derived(cell.w + gap)
  const stepY = $derived(cell.h + gap)
  const size = (cells: number, one: number) => cells * one + (cells - 1) * gap

  // ---- swiping between pages

  let drag = $state<{ id: number; x: number; y: number; at: number; by: number; speed: number; going: boolean } | null>(null)

  function down(e: PointerEvent) {
    if (drag || e.button !== 0 || (e.target as Element).closest('[data-keeps-finger]')) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, by: 0, speed: 0, going: false }
  }
  function move(e: PointerEvent) {
    if (drag?.id !== e.pointerId) return
    const dx = e.clientX - drag.x
    if (!drag.going) {
      const way = direction(dx, e.clientY - drag.y)
      if (way === 'y') drag = null
      if (way !== 'x' || !drag) return
      drag.going = true
    }
    const edge = (deck.page === 0 && dx > 0) || (deck.page === deck.names.length - 1 && dx < 0)
    const by = edge ? dx / 4 : dx
    const speed = (by - drag.by) / Math.max(1, e.timeStamp - drag.at)
    drag = { ...drag, by, at: e.timeStamp, speed: drag.speed * 0.4 + speed * 0.6 }
  }
  function up(e: PointerEvent) {
    if (drag?.id !== e.pointerId) return
    const { by, speed, going } = drag
    drag = null
    if (!going || e.type === 'pointercancel') return
    if (Math.abs(by) > width / 3 || (Math.abs(speed) > 0.4 && by * speed > 0)) deck.go(deck.page - Math.sign(by))
  }

  // ---- moving and resizing tiles

  let moving = $state<{ id: string; x: number; y: number; corner: boolean; from: Layout; forget: () => void } | null>(null)

  function pull(page: Page, tile: TileData, corner: boolean, dx: number, dy: number) {
    if (moving?.id !== tile.id) {
      deck.chosen = tile.id
      moving = { id: tile.id, x: 0, y: 0, corner, from: $state.snapshot(deck.layout(page)), forget: deck.remember() }
    }
    moving.x += dx
    moving.y += dy
    const old = moving.from[tile.id]!
    const [right, below] = [Math.round(moving.x / stepX), Math.round(moving.y / stepY)]
    const small = least(tile.kind)
    const within = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
    const spot = corner
      ? { ...old, w: within(old.w + right, small.w, deck.grid.cols - old.x), h: within(old.h + below, small.h, deck.grid.rows - old.y) }
      : { ...old, x: within(old.x + right, 0, deck.grid.cols - old.w), y: within(old.y + below, 0, deck.grid.rows - old.h) }
    // No room there: the tile stays where it last fitted
    deck.put(tile.id, spot, moving.from)
  }

  function drop(page: Page) {
    if (moving && JSON.stringify(moving.from) === JSON.stringify(deck.layout(page))) moving.forget()
    moving = null
  }

  /** Where a tile is drawn: in its place, or under the finger. */
  function box(tile: TileData, spot: Spot) {
    const at = { x: pad + spot.x * stepX, y: pad + spot.y * stepY, w: size(spot.w, cell.w), h: size(spot.h, cell.h) }
    if (moving?.id !== tile.id) return at
    const old = moving.from[tile.id]!
    if (moving.corner) return { ...at, w: Math.max(cell.w, size(old.w, cell.w) + moving.x), h: Math.max(cell.h, size(old.h, cell.h) + moving.y) }
    return { ...at, x: pad + old.x * stepX + moving.x, y: pad + old.y * stepY + moving.y }
  }

  // Turning the iPad ends whatever a finger was doing
  $effect(() => {
    // Not simply higher than wide: an upright iPad also has bars above and below the pages
    const tall = height > width * 0.8
    untrack(() => {
      if (!width || tall === deck.tall) return
      deck.tall = tall
      moving = null
    })
  })
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="pages"
  bind:clientWidth={width}
  bind:clientHeight={height}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
>
  <div class={['strip', { still: drag?.going }]} style:translate="calc({-100 * deck.page}% + {drag?.by ?? 0}px)">
    {#each deck.pages as page, n (page.id)}
      <section class="page" aria-label={page.name} inert={n !== deck.page || undefined}>
        <div class="floor" {@attach touch(() => ({ hold: () => deck.editing || deck.startEditing(), tap: () => (deck.chosen = null) }))}></div>
        {#if width}
          {#if deck.editing}
            {#each { length: deck.grid.cols * deck.grid.rows }, i}
              <div
                class="hole"
                style:translate="{pad + (i % deck.grid.cols) * stepX}px {pad + Math.floor(i / deck.grid.cols) * stepY}px"
                style:width="{cell.w}px"
                style:height="{cell.h}px"
              ></div>
            {/each}
          {/if}
          {#each page.tiles as tile (tile.id)}
            {const spot = $derived(deck.layout(page)[tile.id])}
            {#if spot}
              {const at = $derived(box(tile, spot))}
              <div
                class={['spot', { lifted: moving?.id === tile.id, chosen: deck.editing && deck.chosen === tile.id }]}
                data-tile={tile.id}
                style:translate="{at.x}px {at.y}px"
                style:width="{at.w}px"
                style:height="{at.h}px"
              >
                <div class="hold" inert={deck.editing || undefined}>
                  <Tile {deck} {tile} {spot}>{@render face(tile)}</Tile>
                </div>
                {#if deck.editing}
                  <button
                    class="grip"
                    type="button"
                    aria-label="Change {tile.label}"
                    data-keeps-finger
                    {@attach touch(() => ({
                      tap: () => (deck.chosen = tile.id),
                      slide: (dx, dy) => pull(page, tile, false, dx, dy),
                      end: () => drop(page),
                      allWays: true,
                    }))}
                  ></button>
                  <div
                    class="corner"
                    data-keeps-finger
                    {@attach touch(() => ({ slide: (dx, dy) => pull(page, tile, true, dx, dy), end: () => drop(page), allWays: true }))}
                  ></div>
                {/if}
              </div>
            {/if}
          {/each}
        {/if}
      </section>
    {/each}
    {#if mixer}<section class="page" aria-label="Mixer" inert={!deck.onMixer || undefined}>{@render mixer()}</section>{/if}
  </div>

  {#if deck.folder}
    {const folder = $derived(deck.folder)}
    <div class="folder" data-keeps-finger>
      <button class="away" type="button" aria-label="Close folder" onclick={() => (deck.folder = null)}></button>
      <div class="inside" role="dialog" aria-label={folder.label} style:--cell-w="{cell.w}px" style:--cell-h="{cell.h}px" style:--gap="{gap}px">
        <h2>{folder.label}</h2>
        <button class="close" type="button" aria-label="Close" onclick={() => (deck.folder = null)}><Icon name="x" /></button>
        {#each folder.inside ?? [] as tile (tile.id)}
          {const spot = $derived({ x: 0, y: 0, w: 1, h: 1 })}
          <Tile {deck} {tile} {spot}>{@render face(tile)}</Tile>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  .pages { position: relative; overflow: hidden; touch-action: none; }
  .strip { display: flex; width: 100%; height: 100%; transition: translate var(--time-page) var(--ease), opacity 0.3s; }
  .pages:has(.folder) .strip { opacity: 0.35; }
  .strip.still { transition: none; }
  .page { position: relative; flex: none; width: 100%; height: 100%; }
  .floor { position: absolute; inset: 0; }
  .spot, .hole { position: absolute; top: 0; left: 0; }
  .hole { pointer-events: none; }
  .spot { transition: translate var(--time-move) var(--ease), width var(--time-move) var(--ease), height var(--time-move) var(--ease); }
  .lifted { z-index: 3; transition: none; }
  .chosen { z-index: 2; }
  .hold { width: 100%; height: 100%; }
  .grip { position: absolute; inset: 0; width: 100%; height: 100%; background: none; }
  .corner { position: absolute; right: -10px; bottom: -10px; width: 48px; height: 48px; }
  .folder { position: absolute; inset: 0; z-index: 5; display: grid; place-items: center; }
  .away { position: absolute; inset: 0; width: 100%; height: 100%; background: none; }
  .inside { position: relative; display: grid; grid-template-columns: repeat(3, var(--cell-w)); grid-template-rows: auto; grid-auto-rows: var(--cell-h); gap: var(--gap); }
  .inside h2 { grid-column: 1 / 3; align-self: center; }
  .close { justify-self: end; align-self: center; display: grid; place-items: center; width: 56px; height: 56px; font-size: 28px; }
</style>
