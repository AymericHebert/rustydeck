<script lang="ts">
  // What belongs to the whole deck, and to this window.
  import { holds, mostPages, type Page, type Theme, themes } from '../deck/deck.svelte.ts'
  import { coolest, hottest, type Limits, usual } from '../deck/gauges.ts'
  import type { Computer } from './computer.svelte.ts'
  import type { Desk } from './desk.svelte.ts'
  import WallpaperPicker from './WallpaperPicker.svelte'

  const { desk, computer }: { desk: Desk; computer: Computer } = $props()
  const deck = $derived(desk.deck)
  const tools = $derived(deck.pc.tools)
  const parts: [keyof Limits, string][] = [['cpu', 'CPU'], ['gpu', 'GPU']]
  const full = $derived(deck.pages.length >= mostPages)
</script>

<section class="group">
  <div><h2>Light or dark</h2><p class="soft">For the deck on the iPad and for this window. “System” is as each of them has it.</p></div>
  <div class="segments">
    {#each Object.entries(themes) as [id, name] (id)}
      <button type="button" aria-pressed={deck.theme === id} onclick={() => deck.setTheme(id as Theme)}>{name}</button>
    {/each}
  </div>
</section>
<section class="group" aria-label="How long to hold">
  <div><h2>How long to hold</h2><p class="soft">Until a tile on the iPad does what it does when held. A line around the tile shows how far it is. Let go before, and nothing happens.</p></div>
  <div class="segments">
    {#each holds as seconds (seconds)}
      <button type="button" aria-pressed={deck.hold === seconds} onclick={() => deck.setHold(seconds)}>{seconds} s</button>
    {/each}
  </div>
</section>
<section class="group" aria-label="When a temperature is hot">
  <div><h2>When a temperature is hot</h2><p class="soft">From here on, it turns orange or red on the PC stats. rustydeck starts with {usual.cpu.join(' and ')} °C for the CPU, and {usual.gpu.join(' and ')} °C for the GPU.</p></div>
  <div class="limits">
    {#each parts as [part, name] (part)}
      <span>{name}</span>
      {#each [['warm', 'Orange'], ['hot', 'Red']] as const as [which, colour], i (which)}
        <label data-tone={which === 'warm' ? 'orange' : 'red'}>
          <i></i>{colour} from
          <input
            class="field"
            type="number"
            aria-label={`${name}: ${colour.toLowerCase()} from`}
            min={coolest + i}
            max={hottest - 1 + i}
            value={deck.limits[part][i]}
            onchange={(e) => {
              if (e.currentTarget.value) deck.setLimit(part, which, e.currentTarget.valueAsNumber)
              // What doesn't fit becomes the nearest that does
              e.currentTarget.value = String(deck.limits[part][i])
            }}
          /> °C
        </label>
      {/each}
    {/each}
  </div>
</section>
<section class="group" aria-label="Wallpaper of the deck">
  <div><h2>Wallpaper of the deck</h2><p class="soft">Behind all pages on the iPad. A page can have its own: choose the page, then look on the right.</p></div>
  <div><WallpaperPicker {tools} value={deck.wallpaper} choose={(w) => deck.setWallpaper(w)} /></div>
</section>
<section class="group" aria-label="Background of this window">
  <div><h2>Background of this window</h2><p class="soft">Shines through softly behind everything here.</p></div>
  <div><WallpaperPicker {tools} value={computer.info?.wallpaper} choose={(w) => void computer.setWallpaper(w)} /></div>
</section>
<section class="group">
  <div><h2>Pages in a file</h2><p class="soft">For keeping a copy, or for another PC. One page alone: right-click it on the left.</p></div>
  <div class="row">
    <button type="button" class="push" onclick={() => (desk.asking = { what: 'export', pages: $state.snapshot(deck.pages) as Page[] })}>Export all pages…</button>
    <label class={['push', 'pick', { off: full }]}>
      Import pages…
      <input
        type="file"
        accept=".json,application/json"
        aria-label="Import pages"
        disabled={full}
        onchange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) desk.asking = { what: 'import', file }
        }}
      />
    </label>
  </div>
</section>

<style>
  .group { display: grid; grid-template-columns: minmax(200px, 300px) minmax(0, 1fr); gap: 32px; align-items: start; }
  .segments { justify-self: start; min-width: 260px; }
  .row { display: flex; gap: 8px; }
  .limits { display: grid; grid-template-columns: repeat(3, auto); justify-content: start; align-items: center; gap: 10px 28px; }
  .limits label { display: flex; align-items: center; gap: 8px; white-space: nowrap; }
  .limits input { width: 72px; }
  .limits i { width: 12px; height: 12px; border-radius: 50%; background: var(--tone); }
</style>
