<script lang="ts">
  // The pages side by side, swiping between them, and moving and resizing tiles.
  import { type Snippet, untrack } from 'svelte'
  import { least, type Deck, type Page, type Tile as TileData } from './deck.svelte.ts'
  import Icon from './Icon.svelte'
  import Mixer from './Mixer.svelte'
  import type { Grid, Layout, Spot } from './layout.ts'
  import Tile from './Tile.svelte'
  import { direction, touch } from './touch.ts'

  interface Props {
    deck: Deck
    face: Snippet<[TileData]>
    /** A right click on a tile, or beside them, in the PC's window */
    menu?: (e: MouseEvent, tile?: TileData) => void
    /** A double click on a tile there */
    open?: (tile: TileData) => void
  }
  const { deck, face, menu, open }: Props = $props()

  // The same as in the CSS, in points
  const token = (name: string) => parseFloat(getComputedStyle(document.documentElement).getPropertyValue(name))
  const gap = token('--gap')
  const pad = token('--pad')

  let width = $state(0)
  let height = $state(0)
  /** The places of a page. Each page has its own size of tiles. */
  function measure({ cols, rows }: Grid) {
    const w = (width - 2 * pad - (cols - 1) * gap) / cols
    const h = (height - 2 * pad - (rows - 1) * gap) / rows
    return { cols, rows, w, h, stepX: w + gap, stepY: h + gap }
  }
  const now = $derived(measure(deck.grid))
  let node: HTMLDivElement
  /** The PC's window shows the iPad smaller than it is. Fingers and mice are measured on the screen. */
  const shrunk = () => node.getBoundingClientRect().width / width || 1
  const size = (cells: number, one: number) => cells * one + (cells - 1) * gap

  // ---- swiping between pages

  let drag = $state<{ id: number; x: number; y: number; at: number; by: number; speed: number; going: boolean } | null>(null)

  function down(e: PointerEvent) {
    // In the PC's window, the pages are chosen from a list
    if (deck.editing || drag || e.button !== 0 || (e.target as Element).closest('[data-keeps-finger]')) return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, by: 0, speed: 0, going: false }
  }
  function move(e: PointerEvent) {
    if (drag?.id !== e.pointerId) return
    const dx = (e.clientX - drag.x) / shrunk()
    if (!drag.going) {
      const way = direction(e.clientX - drag.x, e.clientY - drag.y)
      if (way === 'y') drag = null
      if (way !== 'x' || !drag) return
      drag.going = true
    }
    const edge = (deck.page === 0 && dx > 0) || (deck.page === deck.pages.length - 1 && dx < 0)
    const by = edge ? dx / 4 : dx
    const speed = (by - drag.by) / Math.max(1, e.timeStamp - drag.at)
    drag = { ...drag, by, at: e.timeStamp, speed: drag.speed * 0.4 + speed * 0.6 }
  }
  function up(e: PointerEvent) {
    if (drag?.id !== e.pointerId) return
    const { by, speed, going } = drag
    drag = null
    if (!going || e.type === 'pointercancel') return
    if (Math.abs(by) > width / 3 || (Math.abs(speed) > 0.4 && by * speed > 0)) deck.turn(deck.page - Math.sign(by))
  }

  // ---- moving and resizing tiles

  let moving = $state<{ id: string; x: number; y: number; corner: boolean; from: Layout; forget: () => void } | null>(null)

  function pull(page: Page, tile: TileData, corner: boolean, dx: number, dy: number) {
    if (moving?.id !== tile.id) {
      deck.choose(tile.id)
      moving = { id: tile.id, x: 0, y: 0, corner, from: $state.snapshot(deck.layout(page)), forget: deck.remember() }
    }
    moving.x += dx / shrunk()
    moving.y += dy / shrunk()
    const old = moving.from[tile.id]!
    const [right, below] = [Math.round(moving.x / now.stepX), Math.round(moving.y / now.stepY)]
    const small = least(tile.kind)
    const within = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v))
    const spot = corner
      ? { ...old, w: within(old.w + right, small.w, now.cols - old.x), h: within(old.h + below, small.h, now.rows - old.y) }
      : { ...old, x: within(old.x + right, 0, now.cols - old.w), y: within(old.y + below, 0, now.rows - old.h) }
    // No room there: the tile stays where it last fitted
    deck.put(tile.id, spot, moving.from)
  }

  function drop(page: Page) {
    if (moving && JSON.stringify(moving.from) === JSON.stringify(deck.layout(page))) moving.forget()
    moving = null
  }

  /** Where a tile is drawn: in its place, or under the finger. */
  function box(tile: TileData, spot: Spot, { w, h, stepX, stepY }: ReturnType<typeof measure>) {
    const at = { x: pad + spot.x * stepX, y: pad + spot.y * stepY, w: size(spot.w, w), h: size(spot.h, h) }
    if (moving?.id !== tile.id) return at
    const old = moving.from[tile.id]!
    if (moving.corner) return { ...at, w: Math.max(w, size(old.w, w) + moving.x), h: Math.max(h, size(old.h, h) + moving.y) }
    return { ...at, x: pad + old.x * stepX + moving.x, y: pad + old.y * stepY + moving.y }
  }

  // ---- the order in a folder

  let carried = $state<{ id: string; x: number; y: number; from: number; forget: () => void } | null>(null)

  /** Three beside each other, as in the CSS. The others make room while the finger moves. */
  function carry(tile: TileData, dx: number, dy: number) {
    const inside = deck.folder?.inside
    if (!inside) return
    if (carried?.id !== tile.id) {
      deck.choose(tile.id)
      carried = { id: tile.id, x: 0, y: 0, from: inside.indexOf(tile), forget: deck.remember() }
    }
    carried.x += dx / shrunk()
    carried.y += dy / shrunk()
    const col = (carried.from % 3) + Math.round(carried.x / now.stepX)
    const row = Math.floor(carried.from / 3) + Math.round(carried.y / now.stepY)
    if (col >= 0 && col < 3 && row >= 0) deck.reorder(tile.id, Math.min(inside.length - 1, row * 3 + col))
  }
  function putDown() {
    if (carried && deck.folder?.inside?.findIndex((t) => t.id === carried!.id) === carried.from) carried.forget()
    carried = null
  }
  /** The tile under the finger is drawn where the finger is, not where it will land. */
  function offset(tile: TileData, n: number) {
    if (carried?.id !== tile.id) return undefined
    const x = ((carried.from % 3) - (n % 3)) * now.stepX + carried.x
    const y = (Math.floor(carried.from / 3) - Math.floor(n / 3)) * now.stepY + carried.y
    return `${x}px ${y}px`
  }

  // Turning the iPad ends whatever a finger was doing
  $effect(() => {
    // Not simply higher than wide: an upright iPad also has bars above and below the pages
    const tall = height > width * 0.8
    untrack(() => {
      if (!width || tall === deck.tall) return
      deck.tall = tall
      moving = null
      carried = null
    })
  })
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
  class="pages"
  bind:this={node}
  bind:clientWidth={width}
  bind:clientHeight={height}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
>
  <div class={['strip', { still: drag?.going }]} style:translate="calc({-100 * deck.page}% + {drag?.by ?? 0}px)">
    {#each deck.pages as page, n (page.id)}
      {const places = $derived(measure(deck.gridOf(page)))}
      <section class="page" data-tiles={page.size ?? 'normal'} aria-label={page.name} inert={n !== deck.page || undefined}>
        <div class="floor" {@attach touch(() => ({ tap: () => deck.choose(null) }))} oncontextmenu={menu}></div>
        {#if page.mixer}
          <div class="hold" inert={deck.editing || undefined}><Mixer {deck} /></div>
        {:else if width}
          {#if deck.editing}
            {#each { length: places.cols * places.rows }, i}
              <div
                class="hole"
                style:translate="{pad + (i % places.cols) * places.stepX}px {pad + Math.floor(i / places.cols) * places.stepY}px"
                style:width="{places.w}px"
                style:height="{places.h}px"
              ></div>
            {/each}
          {/if}
          {#each page.tiles as tile (tile.id)}
            {const spot = $derived(deck.layout(page)[tile.id])}
            {#if spot}
              {const at = $derived(box(tile, spot, places))}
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
                    oncontextmenu={menu && ((e) => menu(e, tile))}
                    ondblclick={open && (() => open(tile))}
                    {@attach touch(() => ({
                      tap: () => deck.choose(tile.id),
                      slide: (dx, dy) => pull(page, tile, false, dx, dy),
                      end: () => drop(page),
                      ways: 'all',
                    }))}
                  ></button>
                  <div
                    class="corner"
                    {@attach touch(() => ({ slide: (dx, dy) => pull(page, tile, true, dx, dy), end: () => drop(page), ways: 'all' }))}
                  ></div>
                {/if}
              </div>
            {/if}
          {/each}
        {/if}
      </section>
    {/each}
  </div>

  {#if deck.folder}
    {const folder = $derived(deck.folder)}
    <div class="folder" data-keeps-finger data-tiles={deck.current?.size ?? 'normal'}>
      <button class="away" type="button" aria-label="Close folder" onclick={() => (deck.openFolder = null)}></button>
      <div class="inside" role="dialog" aria-label={folder.label} style:--cell-w="{now.w}px" style:--cell-h="{now.h}px" style:--gap="{gap}px">
        <h2>{folder.label}</h2>
        <button class="close" type="button" aria-label="Close" onclick={() => (deck.openFolder = null)}><Icon name="x" /></button>
        {#each folder.inside ?? [] as tile, n (tile.id)}
          {const spot = $derived({ x: 0, y: 0, w: 1, h: 1 })}
          <div class={['small', { lifted: carried?.id === tile.id, chosen: deck.editing && deck.chosen === tile.id }]} data-tile={tile.id} style:translate={offset(tile, n)}>
            <div class="hold" inert={deck.editing || undefined}><Tile {deck} {tile} {spot}>{@render face(tile)}</Tile></div>
            {#if deck.editing}
              <button
                class="grip"
                type="button"
                aria-label="Change {tile.label}"
                oncontextmenu={menu && ((e) => menu(e, tile))}
                ondblclick={open && (() => open(tile))}
                {@attach touch(() => ({ tap: () => deck.choose(tile.id), slide: (dx, dy) => carry(tile, dx, dy), end: putDown, ways: 'all' }))}
              ></button>
            {/if}
          </div>
        {:else}
          <p>{deck.editing ? 'Nothing in it yet. Choose something from “Add a tile”.' : 'This folder is empty.'}</p>
        {/each}
      </div>
    </div>
  {/if}
</div>

<style>
  /* Not `hidden`: then the browser could still scroll to a button on another page, and everything would stay shifted */
  .pages { position: relative; overflow: clip; touch-action: none; }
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
  .hold { position: relative; width: 100%; height: 100%; }
  .grip { position: absolute; inset: 0; width: 100%; height: 100%; background: none; cursor: grab; }
  .lifted .grip { cursor: grabbing; }
  .corner { position: absolute; right: -10px; bottom: -10px; width: 48px; height: 48px; cursor: nwse-resize; }
  .folder { position: absolute; inset: 0; z-index: 5; display: grid; place-items: center; }
  .small { position: relative; min-width: 0; min-height: 0; }
  .inside p { grid-column: 1 / -1; align-self: center; padding: 0 8px; }
  .away { position: absolute; inset: 0; width: 100%; height: 100%; background: none; }
  .inside { position: relative; display: grid; grid-template-columns: repeat(3, var(--cell-w)); grid-template-rows: auto; grid-auto-rows: var(--cell-h); gap: var(--gap); }
  .inside h2 { grid-column: 1 / 3; align-self: center; }
  .close { justify-self: end; align-self: center; display: grid; place-items: center; width: 56px; height: 56px; font-size: 28px; }
</style>
