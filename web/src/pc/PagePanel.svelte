<script lang="ts">
  // What can be changed about the page in view, while no tile is chosen.
  import { mostPages, type Size } from '../deck/deck.svelte.ts'
  import Icon from '../deck/Icon.svelte'
  import type { Desk } from './desk.svelte.ts'
  import Typed from './Typed.svelte'
  import WallpaperPicker from './WallpaperPicker.svelte'

  const { desk }: { desk: Desk } = $props()
  const deck = $derived(desk.deck)

  const sizes: [Size, string][] = [['large', 'Large'], ['normal', 'Normal'], ['small', 'Small']]
  const page = $derived(deck.current)
  /** Chosen just now, but no picture yet */
  let wantsOwn = $state(false)
  const own = $derived(wantsOwn || page?.wallpaper !== undefined)

  function same() {
    wantsOwn = false
    if (!page?.wallpaper) return
    deck.remember()
    delete page.wallpaper
  }
  function size(id: Size) {
    if ((page?.size ?? 'normal') !== id && !deck.setSize(id)) deck.say('There are too many tiles on this page for that.')
  }
</script>

{#if page}
  <h2>Page</h2>
  <div class="part">
    <Typed label="Name" value={page.name} {deck} needed change={(text) => (page.name = text)} />
    <div class="pair">
      <span>Icon</span>
      <button type="button" class="push" aria-label="Change the icon" onclick={() => (desk.asking = { what: 'page-icon' })}><Icon name={page.icon} />Change…</button>
    </div>
  </div>
  <div class="part">
    <h3>Comes up by itself</h3>
    <p class="soft">{page.programs ? 'The iPad shows this page while one of these is in front on the PC.' : 'Link a game or a program. The iPad shows this page while it is in front on the PC.'}</p>
    {#each page.programs ?? [] as file (file)}
      <div class="linked"><Icon name="app-window" /><span>{file}</span><button type="button" class="tool" aria-label="Remove {file}" title="Remove" onclick={() => deck.unlinkProgram(file)}><Icon name="x" /></button></div>
    {/each}
    <button type="button" class="push" onclick={() => (desk.asking = { what: 'link' })}>Add a program…</button>
  </div>
  {#if !page.mixer}
  <div class="part">
    <h3>Size of the tiles</h3>
    <div class="segments">
      {#each sizes as [id, name] (id)}<button type="button" aria-pressed={(page.size ?? 'normal') === id} onclick={() => size(id)}>{name}</button>{/each}
    </div>
  </div>
  {/if}
  <div class="part">
    <h3>Wallpaper</h3>
    <div class="segments">
      <button type="button" aria-pressed={!own} onclick={same}>The deck's</button>
      <button type="button" aria-pressed={own} onclick={() => (wantsOwn = true)}>Its own</button>
    </div>
    {#if own}
      <WallpaperPicker
        tools={deck.pc.tools}
        value={page.wallpaper}
        choose={(wallpaper) => {
          deck.remember()
          page.wallpaper = wallpaper
        }}
      />
    {/if}
  </div>
  <div class="part">
    <button type="button" class="push" onclick={() => desk.exportPage()}>Export this page…</button>
    <div class="two">
      <button type="button" class="push" disabled={deck.pages.length >= mostPages} onclick={() => deck.duplicatePage()}>Duplicate</button>
      <button type="button" class="push danger" disabled={deck.pages.length < 2} onclick={() => deck.removePage()}>Delete</button>
    </div>
  </div>
  <p class="soft hint">{page.mixer ? 'This page shows rustymix, and the iPad can change everything on it. rustymix has to be open on this PC.' : 'Click a tile to change it, or drag it to another place. Pull its corner to change its size. A right click shows what else there is.'}</p>
{/if}

<style>
  .linked { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 8px; }
  .linked span { min-width: 0; overflow-wrap: anywhere; }
  .hint { padding: 14px 16px; line-height: 1.45; }
</style>
