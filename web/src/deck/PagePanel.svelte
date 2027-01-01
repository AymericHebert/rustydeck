<script lang="ts">
  // What can be changed about the page in view.
  import { type Deck, mostPages, type Size } from './deck.svelte.ts'
  import ExportDialog from './ExportDialog.svelte'
  import Icon from './Icon.svelte'
  import IconDialog from './IconDialog.svelte'
  import Typed from './Typed.svelte'
  import WallpaperPicker from './WallpaperPicker.svelte'

  const { deck }: { deck: Deck } = $props()

  const sizes: [Size, string][] = [['large', 'Large'], ['normal', 'Normal'], ['small', 'Small']]
  const tools = $derived(deck.pc.tools)
  const page = $derived(deck.current)
  let full = $state(false)
  let dialog = $state<'icon' | 'export' | null>(null)
  /** Chosen just now, but no picture yet */
  let wantsOwn = $state(false)
  const own = $derived(wantsOwn || page?.wallpaper !== undefined)

  function same() {
    wantsOwn = false
    if (!page?.wallpaper) return
    deck.remember()
    delete page.wallpaper
  }
</script>

{#if page}
  <div class="editor" data-keeps-finger>
    <h2>This page</h2>
    {#key page.id}<Typed label="Name" value={page.name} {deck} needed change={(text) => (page.name = text)} />{/key}
    <div class="part">
      <h3>Icon</h3>
      <button type="button" class="wide" onclick={() => (dialog = 'icon')}><Icon name={page.icon} />Change the icon</button>
    </div>
    <div class="part">
      <h3>Tiles</h3>
      <div class="segments">
        {#each sizes as [id, name] (id)}
          <button type="button" aria-pressed={(page.size ?? 'normal') === id} onclick={() => (full = (page.size ?? 'normal') !== id && !deck.setSize(id))}>{name}</button>
        {/each}
      </div>
      {#if full}<p class="problem" role="status">There are too many tiles on this page for that.</p>{/if}
    </div>
    <div class="part">
      <h3>Wallpaper</h3>
      <div class="segments">
        <button type="button" aria-pressed={!own} onclick={same}>Same as the deck</button>
        <button type="button" aria-pressed={own} onclick={() => (wantsOwn = true)}>Its own</button>
      </div>
      {#if own}
        <WallpaperPicker
          {tools}
          value={page.wallpaper}
          choose={(wallpaper) => {
            deck.remember()
            page.wallpaper = wallpaper
          }}
        />
      {/if}
    </div>
    <div class="part deeds">
      <button type="button" disabled={deck.page === 0} onclick={() => deck.movePage(-1)}><Icon name="arrow-left" />Earlier</button>
      <button type="button" disabled={deck.page === deck.pages.length - 1} onclick={() => deck.movePage(1)}>Later<Icon name="arrow-right" /></button>
      <button type="button" disabled={deck.pages.length >= mostPages} onclick={() => deck.duplicatePage()}><Icon name="copy" />Duplicate</button>
      <button type="button" class="danger" disabled={deck.pages.length < 2} onclick={() => deck.removePage()}><Icon name="trash" />Delete</button>
    </div>
    {#if tools}<button type="button" class="wide" onclick={() => (dialog = 'export')}><Icon name="download-simple" />Export this page</button>{/if}
  </div>
  {#if dialog === 'icon'}
    <IconDialog
      icon={page.icon}
      pictures={false}
      choose={(icon) => {
        deck.remember()
        page.icon = icon
      }}
      close={() => (dialog = null)}
    />
  {:else if dialog === 'export'}
    <ExportDialog {deck} pages={[$state.snapshot(page) as typeof page]} close={() => (dialog = null)} />
  {/if}
{/if}
