<script lang="ts">
  // The window on the PC: the pages and what can be added on the left, the iPad in the middle, and what is chosen on the right.
  import { onMount } from 'svelte'
  import '../deck/app.css'
  import '../deck/deck.css'
  import { mostPages } from '../deck/deck.svelte.ts'
  import Icon from '../deck/Icon.svelte'
  import { Remote } from '../deck/remote.svelte.ts'
  import Wallpaper from '../deck/Wallpaper.svelte'
  import Canvas from './Canvas.svelte'
  import { Computer } from './computer.svelte.ts'
  import { Desk } from './desk.svelte.ts'
  import Dialogs from './Dialogs.svelte'
  import Ipads from './Ipads.svelte'
  import Menu from './Menu.svelte'
  import PagePanel from './PagePanel.svelte'
  import Palette from './Palette.svelte'
  import './pc.css'
  import Settings from './Settings.svelte'
  import TilePanel from './TilePanel.svelte'
  import Warnings from './Warnings.svelte'

  const remote = new Remote(`ws://${location.host}/api/pc/live`, { current: '', works: () => {}, wrong: () => false }, true)
  const deck = remote.deck
  const computer = new Computer()
  const desk = new Desk(deck, remote)

  function add() {
    desk.view = 'ipads'
    void computer.add()
  }

  onMount(() => {
    // The tray's “Show QR code”
    const hash = () => void (location.hash === '#qr' && add())
    void computer.refresh().then(() => {
      // Without an iPad, that comes first
      if (computer.info && !computer.info.devices.length) desk.view = 'ipads'
      hash()
    })
    const stops = [computer.start(), remote.start()]
    addEventListener('hashchange', hash)
    return () => {
      for (const stop of stops) stop()
      removeEventListener('hashchange', hash)
    }
  })

  $effect(() => void (document.documentElement.dataset.theme = deck.theme))
  $effect(() => {
    const now = JSON.stringify(deck.saved)
    const timer = setTimeout(() => remote.save(now), 400)
    return () => clearTimeout(timer)
  })
  function leaving(e: BeforeUnloadEvent) {
    remote.save(JSON.stringify(deck.saved))
    if (deck.pages.length && remote.state !== 'connected' && !remote.allSaved) e.preventDefault()
  }

  // Pages are dragged to sort them. Not with the browser's own drag and drop, because Firefox has none for buttons.
  let carried = $state<{ from: number; y: number; to: number | null } | null>(null)
  function carry(e: PointerEvent) {
    if (!carried || (carried.to === null && Math.abs(e.clientY - carried.y) < 6)) return
    const row = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-page]')
    carried.to = row ? Number(row.dataset.page) : (carried.to ?? carried.from)
  }
  function drop() {
    const { from, to } = carried ?? { from: 0, to: null }
    carried = null
    if (to === null || to === from) return
    desk.goTo(from)
    deck.movePage(to)
  }

  const titles = { ipads: 'iPads', settings: 'Settings' }
  const full = $derived(deck.pages.length >= mostPages)
</script>

<svelte:window onkeydown={(e) => desk.key(e)} onbeforeunload={leaving} onpointermove={carry} onpointerup={drop} onpointercancel={() => (carried = null)} />

<div class={['window', { 'with-panel': desk.view === 'deck' }]}>
  <div class="behind"><Wallpaper wallpaper={computer.info?.wallpaper} url={(id) => remote.tools.url(id)} /></div>

  <nav class="side" aria-label="rustydeck">
    <div class="brand"><img src="/rustydeck-small.svg" alt="" width="22" height="22" /><strong>rustydeck</strong><span class="soft">{computer.info?.version}</span></div>
    <div class="lists">
      <section aria-label="Pages">
        <h2>Pages <button type="button" class="tool" aria-label="Add a page" title={full ? `A deck holds ${mostPages} pages` : 'Add a page'} disabled={full} onclick={() => (desk.asking = { what: 'add-page' })}><Icon name="plus" /></button></h2>
        {#each deck.pages as page, n (page.id)}
          <button
            type="button"
            class={['line', { over: carried?.to === n && carried.from !== n }]}
            data-page={n}
            aria-current={desk.view === 'deck' && deck.page === n ? 'page' : undefined}
            onclick={() => desk.goTo(n)}
            oncontextmenu={(e) => desk.pageMenu(e, n)}
            onpointerdown={(e) => e.button === 0 && (carried = { from: n, y: e.clientY, to: null })}
          ><Icon name={page.icon} /><span>{page.name}</span></button>
        {/each}
      </section>
      {#if desk.view === 'deck'}<section aria-label="Add a tile"><Palette {desk} /></section>{/if}
    </div>
    <section class="below" aria-label="More">
      <button type="button" class="line" aria-current={desk.view === 'ipads' ? 'page' : undefined} onclick={() => (desk.view = 'ipads')}>
        <Icon name="device-tablet" /><span>iPads</span>
        {#if computer.info?.devices.some((d) => d.connected)}<i class="dot" title="Connected"></i>{/if}
      </button>
      <button type="button" class="line" onclick={add}><Icon name="plus" /><span>Add an iPad</span></button>
      <button type="button" class="line" aria-current={desk.view === 'settings' ? 'page' : undefined} onclick={() => (desk.view = 'settings')}><Icon name="gear" /><span>Settings</span></button>
    </section>
  </nav>

  <main>
    <header>
      {#if desk.view === 'deck'}
        <button type="button" class="tool" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!deck.canUndo} onclick={() => deck.undo()}><Icon name="arrow-u-up-left" /></button>
        <button type="button" class="tool" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!deck.canRedo} onclick={() => deck.redo()}><Icon name="arrow-u-up-right" /></button>
        <h1>{deck.current?.name ?? ''}</h1>
        <div class="segments" role="group" aria-label="How the iPad stands">
          <button type="button" aria-pressed={!desk.upright} onclick={() => (desk.upright = false)}>Sideways</button>
          <button type="button" aria-pressed={desk.upright} onclick={() => (desk.upright = true)}>Upright</button>
        </div>
      {:else}
        <h1>{titles[desk.view]}</h1>
      {/if}
      {#if desk.view !== 'ipads'}<span class="soft state" role="status">{remote.state !== 'connected' ? 'Not connected' : remote.allSaved ? 'Saved' : 'Saving…'}</span>{/if}
    </header>
    <Warnings {computer} />
    {#if desk.view === 'deck'}
      {#if deck.pages.length}<Canvas {desk} />{/if}
    {:else}
      <div class="view">
        {#if desk.view === 'ipads'}<Ipads {computer} />{:else}<Settings {desk} {computer} />{/if}
      </div>
    {/if}
    {#if deck.message}<p class="toast" role="status">{deck.message}</p>{/if}
  </main>

  {#if desk.view === 'deck'}
    <aside class="panel" aria-label="What is chosen">
      {#if deck.tile}{#key deck.chosen}<TilePanel {desk} />{/key}{:else if deck.current}{#key deck.current.id}<PagePanel {desk} />{/key}{/if}
    </aside>
  {/if}

  <Dialogs {desk} />
  {#if desk.menu}{#key desk.menu}<Menu {desk} {...desk.menu} />{/key}{/if}
</div>
