<script lang="ts">
  // The deck as it looks on the owner's iPad, as large as there is room for.
  import type { Tile } from '../deck/deck.svelte.ts'
  import Dock from '../deck/Dock.svelte'
  import Face from '../deck/Face.svelte'
  import Pages from '../deck/Pages.svelte'
  import Wallpaper from '../deck/Wallpaper.svelte'
  import type { Desk } from './desk.svelte.ts'

  const { desk }: { desk: Desk } = $props()
  const deck = $derived(desk.deck)

  const FRAME = 16
  const size = $derived(desk.upright ? { width: 1024, height: 1334 } : { width: 1366, height: 992 })
  let roomX = $state(0)
  let roomY = $state(0)
  const scale = $derived(Math.min(1, roomX / (size.width + 2 * FRAME), roomY / (size.height + 2 * FRAME)))
</script>

{#snippet face(tile: Tile)}<Face {deck} {tile} />{/snippet}

<div class="canvas" bind:clientWidth={roomX} bind:clientHeight={roomY}>
  {#if scale > 0}
    <div class="app editing ipad" style:width="{size.width}px" style:height="{size.height}px" style:scale style:--frame="{FRAME}px">
      <Wallpaper wallpaper={deck.current?.wallpaper ?? deck.wallpaper} url={(id) => deck.pc.tools?.url(id)} />
      <Pages {deck} {face} menu={(e, tile) => desk.tileMenu(e, tile)} open={(tile) => desk.open(tile)} />
      <Dock {deck} />
    </div>
  {/if}
</div>

<style>
  .canvas { position: relative; min-width: 0; min-height: 0; margin: 20px; }
  .ipad { position: absolute; left: 50%; top: 50%; translate: -50% -50%; border-radius: 26px; box-shadow: 0 0 0 var(--frame) #17171a, 0 0 0 calc(var(--frame) + 1.5px) rgb(255 255 255 / 0.16), 0 24px 60px rgb(0 0 0 / 0.35); }
</style>
