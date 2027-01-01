<script lang="ts">
  // The picture behind the glass. A new one fades in over the old one.
  import type { Wallpaper } from './deck.svelte.ts'
  import { ready, standard } from './wallpapers.ts'

  interface Props {
    wallpaper?: Wallpaper
    /** Where a picture of the owner can be loaded from, once it has arrived */
    url?: (id: string) => string | undefined
  }
  const { wallpaper = standard, url }: Props = $props()

  const drawing = (w: Wallpaper) => ('ready' in w ? (ready[w.ready] ?? ready.hills!) : undefined)
  const picture = (w: Wallpaper) => ('picture' in w ? url?.(w.picture) : undefined)

  let count = 0
  // svelte-ignore state_referenced_locally
  let layers = $state.raw([{ n: 0, wallpaper }])
  $effect(() => {
    const wanted = JSON.stringify(wallpaper)
    if (JSON.stringify(layers.at(-1)!.wallpaper) !== wanted) layers = [layers.at(-1)!, { n: ++count, wallpaper: JSON.parse(wanted) }]
  })
  const id = $props.id()
</script>

<div class="wallpaper" aria-hidden="true">
  {#each layers as { n, wallpaper } (n)}
    {const drawn = $derived(drawing(wallpaper))}
    {#if drawn}
      <svg class={['layer', { fresh: n > 0 }]} viewBox="0 0 1366 1024" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="{id}-{n}-sky" x2="0" y2="1">
            {#each drawn.sky as [light, dark], i (i)}<stop offset={i} style:stop-color="light-dark({light}, {dark})" />{/each}
          </linearGradient>
          {#each drawn.glows ?? [] as { colour: [light, dark] }, i (i)}
            <radialGradient id="{id}-{n}-{i}">
              <stop offset="0" style:stop-color="light-dark({light}, {dark})" stop-opacity="0.85" />
              <stop offset="1" style:stop-color="light-dark({light}, {dark})" stop-opacity="0" />
            </radialGradient>
          {/each}
        </defs>
        <rect class="sky" width="1366" height="1024" fill="url(#{id}-{n}-sky)" style:color="light-dark({drawn.sky[0][0]}, {drawn.sky[0][1]})" />
        {#each drawn.glows ?? [] as { x, y, r }, i (i)}<circle cx={x} cy={y} {r} fill="url(#{id}-{n}-{i})" />{/each}
        {#if drawn.sun}
          {const { x, y, r, colour: [light, dark] } = $derived(drawn.sun)}
          <circle cx={x} cy={y} {r} style:fill="light-dark({light}, {dark})" />
        {/if}
        {#each drawn.shapes ?? [] as { d, colour: [light, dark] } (d)}<path {d} style:fill="light-dark({light}, {dark})" />{/each}
      </svg>
    {:else}
      {const src = $derived(picture(wallpaper))}
      {#if src}<img class={['layer', { fresh: n > 0 }]} {src} alt="" /><div class="veil"></div>{/if}
    {/if}
  {/each}
</div>

<style>
  .wallpaper { position: absolute; inset: 0; overflow: hidden; background: light-dark(#dfe3ea, #24242b); }
  .layer, .veil { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
  .fresh { animation: fade 0.45s both; }
  /* Any picture may come, and words on the glass must stay easy to read */
  .veil { background: light-dark(rgb(255 255 255 / 0.22), rgb(0 0 0 / 0.38)); }
  @keyframes fade { from { opacity: 0; } }
</style>
