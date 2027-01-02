<script lang="ts">
  // What belongs to the whole deck, and to this window.
  import { holds, mostPages, type Page, type Theme, themes } from '../deck/deck.svelte.ts'
  import type { Computer } from './computer.svelte.ts'
  import type { Desk } from './desk.svelte.ts'
  import DiscordSettings from './DiscordSettings.svelte'
  import WallpaperPicker from './WallpaperPicker.svelte'

  const { desk, computer }: { desk: Desk; computer: Computer } = $props()
  const deck = $derived(desk.deck)
  const tools = $derived(deck.pc.tools)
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
<section class="group" aria-label="Wallpaper of the deck">
  <div><h2>Wallpaper of the deck</h2><p class="soft">Behind all pages on the iPad. A page can have its own: choose the page, then look on the right.</p></div>
  <div><WallpaperPicker {tools} value={deck.wallpaper} choose={(w) => deck.setWallpaper(w)} /></div>
</section>
<section class="group" aria-label="Background of this window">
  <div><h2>Background of this window</h2><p class="soft">Shines through softly behind everything here.</p></div>
  <div><WallpaperPicker {tools} value={computer.info?.wallpaper} choose={(w) => void computer.setWallpaper(w)} /></div>
</section>
<DiscordSettings {computer} />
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
</style>
