<script lang="ts">
  // The deck on the iPad: pages, the bar below them, and the editing panel.
  import { onMount, type Snippet } from 'svelte'
  import './app.css'
  import type { Deck, Tile } from './deck.svelte.ts'
  import './deck.css'
  import Dialog from './Dialog.svelte'
  import Editor from './Editor.svelte'
  import { clock, day, percent } from './format.ts'
  import Icon from './Icon.svelte'
  import Pages from './Pages.svelte'
  import Wallpaper from './Wallpaper.svelte'

  interface Props {
    deck: Deck
    /** No connection to the PC just now */
    away?: boolean
    /** Draws the kinds of tile that this file doesn't know */
    extra?: Snippet<[Tile]>
    mixer?: Snippet
  }
  const { deck, away = false, extra, mixer }: Props = $props()

  let now = $state(new Date())
  onMount(() => {
    const timer = setInterval(() => (now = new Date()), 1000)
    return () => clearInterval(timer)
  })

  const themes = ['system', 'light', 'dark'] as const
  const names = { system: 'System', light: 'Light', dark: 'Dark' }
  let theme = $state(themes.find((t) => t === localStorage.getItem('theme')) ?? 'system')
  $effect(() => {
    localStorage.setItem('theme', theme)
    document.documentElement.dataset.theme = theme
  })
  const nextTheme = () => (theme = themes[(themes.indexOf(theme) + 1) % themes.length]!)

  /** The sheet stays out of the way of the tile that it changes. */
  const left = $derived.by(() => {
    const spot = deck.current && deck.chosen ? deck.layout(deck.current)[deck.chosen] : undefined
    return spot !== undefined && spot.x + spot.w / 2 > deck.grid.cols / 2
  })
</script>

{#snippet face(tile: Tile)}
  {const shown = $derived(deck.shown(tile))}
  {#if tile.kind === 'clock'}
    <div class="clock"><strong>{clock(now)}</strong><span>{day(now)}</span></div>
  {:else if tile.kind === 'slider' || tile.kind === 'channel'}
    <div class="fader">
      <strong>{deck.pc.isOn(tile) ? percent(deck.pc.value(tile)) : 'Off'}</strong>
      <div class="rail" data-track><i class="fill"></i><i class="knob"></i></div>
      <span class="one-line">{tile.label}</span>
    </div>
  {:else if tile.kind === 'button' || tile.kind === 'toggle' || tile.kind === 'folder'}
    <div class="plain">
      {#if tile.kind === 'folder' && tile.inside && shown.text === tile.label}
        <span class="minis">{#each tile.inside as small (small.id)}<i data-tone={small.tone}><Icon name={small.icon} /></i>{/each}</span>
      {:else}
        <span class="tile-icon"><Icon name={shown.icon} /></span>
      {/if}
      {#if tile.kind === 'toggle'}<i class="switch"></i>{/if}
      <span class="label">{shown.text}</span>
      {#if tile.does.up || tile.does.down}<span class="more"><Icon name="caret-up" /><Icon name="caret-down" /></span>{/if}
    </div>
  {:else}
    {@render extra?.(tile)}
  {/if}
{/snippet}

<div class={['app', { editing: deck.editing, away }]}>
  <Wallpaper />
  <Pages {deck} {face} {mixer} />
  {#if deck.message}<p class="message" role="status">{deck.message}</p>{/if}
  <nav class="dock">
    {#if deck.editing}
      <button type="button" disabled={!deck.canUndo} onclick={() => deck.undo()}><Icon name="arrow-u-up-left" />Undo</button>
      <button type="button" onclick={() => deck.add()}><Icon name="plus" />Add tile</button>
      <button type="button" class="theme" aria-label="Theme: {names[theme]}" onclick={nextTheme}><Icon name="circle-half" />{names[theme]}</button>
      <span class="hint">{deck.tile ? 'Pull the corner to resize' : 'Tap a tile to change it, or drag it'}</span>
      <button type="button" class="main" onclick={() => deck.edit(false)}>Done</button>
    {:else}
      <div class="tabs">
        {#each deck.names as { id, name, icon }, n (id)}
          <button type="button" aria-current={deck.page === n ? 'page' : undefined} onclick={() => deck.go(n)}><Icon name={icon} />{name}</button>
        {/each}
      </div>
      <button type="button" disabled={deck.onMixer} onclick={() => deck.startEditing()}><Icon name="pencil-simple" />Edit</button>
      {#if away}<span class="hint" role="status"><Icon name="wifi-slash" />Looking for your PC…</span>{/if}
    {/if}
  </nav>
  {#if deck.tile}<aside class={['sheet', { left }]}><Editor {deck} /></aside>{/if}
  {#if deck.question}
    {const { name, yes } = $derived(deck.question)}
    <Dialog title="{name}?" close={() => (deck.question = null)}>
      <p>Programs close. Save your work on the PC first.</p>
      {#snippet buttons()}
        <button type="button" onclick={() => (deck.question = null)}>Cancel</button>
        <button type="button" class="main" onclick={() => { yes(); deck.question = null }}>{name}</button>
      {/snippet}
    </Dialog>
  {:else if deck.waiting}
    <Dialog title="Allow editing on the PC" close={() => (deck.waiting = false)}>
      <ol>
        <li>On the PC, click the <b>rustydeck icon</b> by the clock.</li>
        <li>Beside this iPad, press <b>Allow editing</b>.</li>
      </ol>
      <p>Editing then starts here by itself, and stays allowed for 15 minutes.</p>
      {#snippet buttons()}
        <button type="button" onclick={() => (deck.waiting = false)}>Cancel</button>
      {/snippet}
    </Dialog>
  {/if}
</div>
