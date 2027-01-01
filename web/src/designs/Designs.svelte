<script lang="ts">
  import { onMount } from 'svelte'
  import Blocks from './Blocks.svelte'
  import Console from './Console.svelte'
  import { Deck } from './deck.svelte.ts'
  import Glass from './Glass.svelte'
  import { pc } from './pc.svelte.ts'
  import * as plans from './plans.ts'

  const designs = [
    { id: 'glass', name: 'Glass', about: 'The sibling of rustymix. Calm frosted panes over a picture, with colour only where it means something.', Design: Glass, deck: new Deck(plans.glass) },
    { id: 'console', name: 'Console', about: 'The icon come to life. A screen on top shows whatever you touch. Keys go down, knobs turn, faders slide.', Design: Console, deck: new Deck(plans.console) },
    { id: 'blocks', name: 'Blocks', about: 'A poster that you can touch. Flat colour from edge to edge, and numbers you can read across the room.', Design: Blocks, deck: new Deck(plans.blocks) },
  ]
  const themes = ['auto', 'light', 'dark'] as const

  const saved = <T extends string>(key: string, allowed: readonly T[], otherwise: T) => allowed.find((v) => v === localStorage.getItem(key)) ?? otherwise
  const ids = ['', ...designs.map((d) => d.id)]
  let open = $state(saved('design', ids, ''))
  let theme = $state(saved('theme', themes, 'auto'))
  let bar = $state(true)
  let width = $state(0)
  const current = $derived(designs.find((d) => d.id === open))

  $effect(() => {
    localStorage.setItem('design', open)
    localStorage.setItem('theme', theme)
    document.documentElement.dataset.theme = theme
  })
  onMount(() => pc.start())

  function show(id: string) {
    open = id
    bar = true
  }
</script>

<div class="stage">
  {#if bar}
    <header class="chooser-bar">
      <button type="button" aria-current={open === '' ? 'page' : undefined} onclick={() => show('')}>All designs</button>
      {#each designs as { id, name } (id)}
        <button type="button" aria-current={open === id ? 'page' : undefined} onclick={() => show(id)}>{name}</button>
      {/each}
      <i></i>
      {#each themes as t (t)}
        <button type="button" aria-pressed={theme === t} onclick={() => (theme = t)}>{{ auto: 'Auto', light: 'Light', dark: 'Dark' }[t]}</button>
      {/each}
      {#if current}<button type="button" onclick={() => (bar = false)}>Hide this bar</button>{/if}
    </header>
  {:else}
    <button class="back" type="button" aria-label="Show the bar" onclick={() => (bar = true)}></button>
  {/if}

  {#if current}
    {#key current.id}
      <main class="open"><current.Design deck={current.deck} /></main>
    {/key}
  {:else}
    <main class="choose">
      <h1>Three designs for rustydeck</h1>
      <p>Open each one and use it. The PC behind it is pretend: nothing here controls yours.</p>
      <div class="cards">
        {#each designs as { id, name, about, Design, deck }, n (id)}
          <button type="button" class="card" onclick={() => show(id)}>
            {#if n === 0}<i class="measure" bind:clientWidth={width}></i>{/if}
            <span class="preview" inert><span style:scale={width / 1366}><Design {deck} /></span></span>
            <strong>{name}</strong>
            <span>{about}</span>
          </button>
        {/each}
      </div>
      <p>Try tapping, holding and swiping tiles, both themes, and the iPad turned upright.</p>
      <p><a href="/test{location.hash}">Connection test</a></p>
    </main>
  {/if}
</div>

<style>
  .stage {
    display: grid;
    grid-template-rows: auto 1fr;
    height: 100%;
    padding-top: env(safe-area-inset-top);
    background: light-dark(#f3f2f5, #1d1d21);
    color: light-dark(#242429, #fff);
    font: 500 16px/1.4 system-ui, sans-serif;
  }
  .chooser-bar { display: flex; align-items: center; height: 44px; padding: 0 14px; background: light-dark(#fff, #000); overflow-x: auto; }
  .chooser-bar button { flex: none; height: 44px; padding: 0 14px; color: light-dark(#66646e, #aeacb8); }
  .chooser-bar i { flex: 1; }
  .chooser-bar :is([aria-current], [aria-pressed='true']) { color: var(--coral); font-weight: 700; }
  /* A corner that the designs leave empty */
  .back { position: absolute; z-index: 20; top: env(safe-area-inset-top); left: 50%; width: 120px; height: 24px; translate: -50%; }
  .back::after { content: ''; display: block; width: 48px; height: 5px; margin: 5px auto; border-radius: 3px; background: light-dark(#242429, #fff); opacity: 0.35; }
  .open { min-height: 0; grid-row: 2; }
  .choose { overflow-y: auto; padding: 32px max(28px, env(safe-area-inset-right)) 32px max(28px, env(safe-area-inset-left)); }
  h1 { font-size: 34px; line-height: 1.2; }
  p { margin: 8px 0; font-size: 18px; color: light-dark(#5c5a64, #b9b7c2); }
  a { color: var(--coral); display: inline-block; padding: 10px 0; }
  .cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 380px), 1fr)); gap: 28px; margin: 28px 0; }
  .card { display: block; text-align: left; font-size: 17px; }
  .card strong { display: block; margin: 14px 0 2px; font-size: 24px; }
  .measure { display: block; }
  .preview { display: block; aspect-ratio: 1366 / 948; overflow: hidden; border-radius: 16px; box-shadow: 0 0 0 1px light-dark(rgb(0 0 0 / 0.15), rgb(255 255 255 / 0.2)); }
  .preview > span { display: block; width: 1366px; height: 948px; transform-origin: 0 0; }
</style>
