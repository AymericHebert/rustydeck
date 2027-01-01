<script lang="ts">
  // The deck on the iPad: pages, the bar below them, and the editing panels. Also the editor in the PC's browser, with the same parts.
  import { onMount, type Snippet } from 'svelte'
  import AddTile from './AddTile.svelte'
  import './app.css'
  import type { Deck, Tile } from './deck.svelte.ts'
  import './deck.css'
  import DeckPanel from './DeckPanel.svelte'
  import Dialog from './Dialog.svelte'
  import Editor from './Editor.svelte'
  import { clock, day, percent } from './format.ts'
  import Icon from './Icon.svelte'
  import PagePanel from './PagePanel.svelte'
  import Pages from './Pages.svelte'
  import { savedTheme, useTheme } from './theme.ts'
  import Wallpaper from './Wallpaper.svelte'

  interface Props {
    deck: Deck
    /** No connection to the PC just now */
    away?: boolean
    /** Draws the kinds of tile that this file doesn't know */
    extra?: Snippet<[Tile]>
    mixer?: Snippet
    /** Set in the PC's browser: what Done does there. The deck is then drawn as an iPad, beside the panels. */
    leave?: () => void
  }
  const { deck, away = false, extra, mixer, leave }: Props = $props()

  let now = $state(new Date())
  onMount(() => {
    const timer = setInterval(() => (now = new Date()), 1000)
    return () => clearInterval(timer)
  })

  let theme = $state(savedTheme())
  $effect(() => useTheme(theme))

  let adding = $state(false)
  const wallpaper = $derived(deck.current?.wallpaper ?? deck.wallpaper)
  const url = (id: string) => deck.pc.tools?.url(id)

  /** The sheet stays out of the way of the tile that it changes. An open folder moves to the left by itself. */
  const left = $derived.by(() => {
    const spot = deck.current && deck.chosen && !deck.folder ? deck.layout(deck.current)[deck.chosen] : undefined
    return spot !== undefined && spot.x + spot.w / 2 > deck.grid.cols / 2
  })

  function openPanel(panel: 'page' | 'deck') {
    deck.chosen = null
    deck.openFolder = null
    deck.panel = deck.panel === panel ? null : panel
  }

  // The size of the pages on the owner's iPad, without the bar below them
  const shapes = { wide: { width: 1366, height: 880 }, tall: { width: 1024, height: 1222 } }
  let shape = $state<keyof typeof shapes>('wide')
  let roomX = $state(0)
  let roomY = $state(0)
  const scale = $derived(Math.min(1, roomX / shapes[shape].width, roomY / shapes[shape].height))
</script>

{#snippet face(tile: Tile)}
  {const shown = $derived(deck.shown(tile))}
  {const own = $derived(tile.picture && shown.icon === tile.icon ? url(tile.picture) : undefined)}
  {#if tile.kind === 'clock'}
    <div class="clock"><strong>{clock(now)}</strong><span>{day(now)}</span></div>
  {:else if tile.kind === 'slider' || tile.kind === 'channel'}
    <div class="fader">
      <strong>{deck.pc.isOn(tile) ? percent(deck.pc.value(tile)) : 'Off'}</strong>
      <div class="rail" data-track><i class="fill"></i><i class="knob"></i></div>
      <span class="one-line">{tile.label}</span>
    </div>
  {:else if tile.kind === 'button' || tile.kind === 'toggle' || tile.kind === 'folder'}
    {#if own && tile.background === 'picture'}<img class="filling" src={own} alt="" />{/if}
    <div class="plain">
      {#if own && tile.background === 'picture'}
        <span></span>
      {:else if own}
        <img class="tile-picture" src={own} alt="" />
      {:else if tile.kind === 'folder' && tile.inside?.length && shown.text === tile.label}
        <span class="minis">
          {#each tile.inside as small (small.id)}
            {const picture = $derived(small.picture && url(small.picture))}
            <i data-tone={small.tone}>{#if picture}<img src={picture} alt="" />{:else}<Icon name={small.icon} />{/if}</i>
          {/each}
        </span>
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

{#snippet pages()}
  <Wallpaper {wallpaper} {url} />
  <Pages {deck} {face} {mixer} />
{/snippet}

<div class={['app', { editing: deck.editing, away, 'on-pc': leave }]}>
  {#if leave}
    <div class="desk" bind:clientWidth={roomX} bind:clientHeight={roomY}>
      <div class="ipad" style:width="{shapes[shape].width}px" style:height="{shapes[shape].height}px" style:scale>{@render pages()}</div>
    </div>
  {:else}
    {@render pages()}
  {/if}
  {#if deck.message}<p class="message" role="status">{deck.message}</p>{/if}
  <nav class="dock">
    {#if deck.editing}
      <button type="button" disabled={!deck.canUndo} onclick={() => deck.undo()}><Icon name="arrow-u-up-left" />Undo</button>
      <button type="button" onclick={() => (adding = true)}><Icon name="plus" />Add tile</button>
      <button type="button" aria-pressed={deck.panel === 'page'} onclick={() => openPanel('page')}><Icon name="app-window" />Page</button>
      <button type="button" aria-pressed={deck.panel === 'deck'} onclick={() => openPanel('deck')}><Icon name="stack" />Deck</button>
      {#if leave}
        <button type="button" onclick={() => (shape = shape === 'wide' ? 'tall' : 'wide')}><Icon name="device-tablet" />{shape === 'wide' ? 'Turn upright' : 'Turn sideways'}</button>
      {/if}
      <button type="button" class="main" onclick={() => (leave ? leave() : deck.edit(false))}>Done</button>
      {#if away}<span class="hint" role="status"><Icon name="wifi-slash" />Looking for your PC…</span>{/if}
    {:else}
      <div class="tabs">
        {#each deck.names as { id, name, icon }, n (id)}
          <button type="button" aria-current={deck.page === n ? 'page' : undefined} onclick={() => deck.go(n)}><Icon name={icon} /><span>{name}</span></button>
        {/each}
      </div>
      <button type="button" disabled={deck.onMixer} onclick={() => deck.startEditing()}><Icon name="pencil-simple" />Edit</button>
      {#if away}<span class="hint" role="status"><Icon name="wifi-slash" />Looking for your PC…</span>{/if}
    {/if}
  </nav>
  {#if deck.editing}
    {#if deck.tile}
      <aside class={['sheet', { left }]}>{#key deck.chosen}<Editor {deck} />{/key}</aside>
    {:else if deck.panel}
      <aside class="sheet">{#if deck.panel === 'page'}<PagePanel {deck} />{:else}<DeckPanel {deck} {theme} setTheme={(t) => (theme = t)} />{/if}</aside>
    {:else if leave}
      <aside class="sheet empty"><p>Click a tile to change it, or drag it to another place. Pull its corner to change its size.</p><p>Every change is saved at once, and the iPad follows.</p></aside>
    {/if}
  {/if}
  {#if adding && deck.editing}<AddTile {deck} close={() => (adding = false)} />{/if}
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
