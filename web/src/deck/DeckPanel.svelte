<script lang="ts">
  // What belongs to the whole deck: its pages, its wallpaper, light or dark, and files with pages.
  import AddPage from './AddPage.svelte'
  import { type Deck, mostPages, type Page } from './deck.svelte.ts'
  import ExportDialog from './ExportDialog.svelte'
  import Icon from './Icon.svelte'
  import ImportDialog from './ImportDialog.svelte'
  import { type Theme, themes } from './theme.ts'
  import WallpaperPicker from './WallpaperPicker.svelte'

  interface Props { deck: Deck; theme: Theme; setTheme: (theme: Theme) => void }
  const { deck, theme, setTheme }: Props = $props()

  const tools = $derived(deck.pc.tools)
  let adding = $state(false)
  let exporting = $state.raw<Page[] | null>(null)
  let file = $state.raw<File | null>(null)
  const full = $derived(deck.pages.length >= mostPages)
</script>

<div class="editor" data-keeps-finger>
  <h2>The deck</h2>
  <div class="part">
    <h3>Pages</h3>
    {#each deck.pages as page, n (page.id)}
      <button type="button" class="wide" aria-pressed={deck.page === n} onclick={() => deck.go(n)}><Icon name={page.icon} />{page.name}</button>
    {/each}
    <button type="button" class="wide" disabled={full} onclick={() => (adding = true)}><Icon name="plus" />Add a page</button>
    {#if full}<p class="soft">A deck holds {mostPages} pages.</p>{/if}
  </div>
  <div class="part">
    <h3>Wallpaper</h3>
    <WallpaperPicker {tools} value={deck.wallpaper} choose={(w) => deck.setWallpaper(w)} />
    {#if deck.current?.wallpaper}<p class="soft">The page in view has its own.</p>{/if}
  </div>
  <div class="part">
    <h3>Light or dark, on this device</h3>
    <div class="segments">
      {#each Object.entries(themes) as [id, name] (id)}
        <button type="button" aria-pressed={theme === id} onclick={() => setTheme(id as Theme)}>{name}</button>
      {/each}
    </div>
  </div>
  {#if tools}
    <div class="part">
      <h3>Files</h3>
      <button type="button" class="wide" onclick={() => (exporting = $state.snapshot(deck.pages) as Page[])}><Icon name="download-simple" />Export all pages</button>
      <label class={['wide', { off: full }]}>
        <Icon name="upload-simple" />Import pages
        <input
          type="file"
          accept=".json,application/json"
          aria-label="Import pages"
          disabled={full}
          onchange={(e) => {
            file = e.currentTarget.files?.[0] ?? null
            e.currentTarget.value = ''
          }}
        />
      </label>
    </div>
  {/if}
</div>

{#if adding}<AddPage {deck} close={() => (adding = false)} />{/if}
{#if exporting}<ExportDialog {deck} pages={exporting} close={() => (exporting = null)} />{/if}
{#if file}<ImportDialog {deck} {file} close={() => (file = null)} />{/if}

<style>
  label { position: relative; }
  input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }
  .off { opacity: 0.3; }
</style>
