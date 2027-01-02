<script lang="ts">
  // A small picture of the deck, or of this window, for choosing how they look.
  import { grids, type Page, type Wallpaper as Choice } from '../deck/deck.svelte.ts'
  import { allChannels, channels } from '../deck/mixer.svelte.ts'
  import Wallpaper from '../deck/Wallpaper.svelte'

  interface Props {
    wallpaper: Choice | undefined
    url?: (id: string) => string | undefined
    /** The tiles of this page are drawn. Without one it is the window. */
    page?: Page
    /** As it is now, if left out */
    theme?: 'light' | 'dark'
  }
  const { wallpaper, url, page, theme }: Props = $props()
  const grid = $derived(grids[page?.size ?? 'normal'].wide)
</script>

<span class={['miniature', { deck: page }]} style:color-scheme={theme} aria-hidden="true">
  {#if page}
    <Wallpaper {wallpaper} {url} />
    <span class="tiles" style:grid-template={page.mixer ? '1fr 6fr / repeat(5, 1fr)' : `repeat(${grid.rows}, 1fr) / repeat(${grid.cols}, 1fr)`}>
      {#if page.mixer}
        <i style:grid-column="1 / -1"></i>
        {#each allChannels.slice(0, 5) as id (id)}<i data-tone={channels[id].tone}></i>{/each}
      {/if}
      {#each page.tiles as tile (tile.id)}
        {const spot = $derived(page.wide[tile.id])}
        {#if spot}<i data-tone={tile.tone} style:grid-area="{spot.y + 1} / {spot.x + 1} / span {spot.h} / span {spot.w}"></i>{/if}
      {/each}
    </span>
  {:else}
    <span class="behind"><Wallpaper {wallpaper} {url} /></span>
    <span class="side">{#each { length: 5 }, n (n)}<i></i>{/each}</span>
    <span class="middle"><i></i><i></i></span>
  {/if}
</span>

<style>
  .miniature { position: relative; display: block; width: 100%; aspect-ratio: 4 / 3; overflow: hidden; border: 1px solid var(--line); border-radius: 8px; background: var(--around); }
  .deck { border: 4px solid #0c0c0e; border-radius: 10px; box-shadow: 0 0 0 1px var(--line); }
  .tiles { position: absolute; inset: 6% 5%; display: grid; gap: 3px; }
  .tiles i { display: grid; place-items: center; min-width: 0; min-height: 0; border-radius: 3px; background: var(--pane); }
  .tiles i::after { content: ''; width: 5px; height: 5px; border-radius: 50%; background: var(--tone, var(--ink)); }
  .behind { position: absolute; inset: -12px; filter: blur(7px); }
  .side, .middle { position: absolute; inset-block: 0; display: grid; align-content: start; }
  .side { left: 0; width: 26%; gap: 6px; padding: 9px 7px; border-right: 1px solid var(--line); background: var(--side); }
  .middle { right: 0; width: 74%; gap: 6px; padding: 14px 12px; background: var(--middle); }
  .side i { height: 4px; border-radius: 2px; background: var(--ink); opacity: 0.35; }
  .side i:first-child { width: 70%; margin-bottom: 3px; background: var(--coral); opacity: 1; }
  .middle i { height: 26px; border: 1px solid var(--line); border-radius: 4px; background: var(--side); }
</style>
