<script lang="ts">
  // The deck on the iPad: the pages, and the bar below them. Changing it happens on the PC.
  import type { Snippet } from 'svelte'
  import './app.css'
  import type { Deck, Tile } from './deck.svelte.ts'
  import './deck.css'
  import Dialog from './Dialog.svelte'
  import Dock from './Dock.svelte'
  import Face from './Face.svelte'
  import Icon from './Icon.svelte'
  import Pages from './Pages.svelte'
  import Wallpaper from './Wallpaper.svelte'

  interface Props {
    deck: Deck
    /** No connection to the PC just now */
    away?: boolean
    extra?: Snippet<[Tile]>
    mixer?: Snippet
  }
  const { deck, away = false, extra, mixer }: Props = $props()

  $effect(() => void (document.documentElement.dataset.theme = deck.theme))

  const fingers = new Set<number>()
  function finger({ type, pointerId, isPrimary }: PointerEvent) {
    // The first finger of a new touch. Whatever is still counted was never told to have gone
    if (type === 'pointerdown' && isPrimary) fingers.clear()
    if (type === 'pointerdown') fingers.add(pointerId)
    else fingers.delete(pointerId)
    deck.touching = fingers.size
  }
</script>

<svelte:window onpointerdowncapture={finger} onpointerupcapture={finger} onpointercancelcapture={finger} />

{#snippet face(tile: Tile)}<Face {deck} {tile} {extra} />{/snippet}

<div class={['app', { away }]}>
  <Wallpaper wallpaper={deck.current?.wallpaper ?? deck.wallpaper} url={(id) => deck.pc.tools?.url(id)} />
  <Pages {deck} {face} {mixer} />
  {#if deck.message}<p class="message" role="status">{deck.message}</p>{/if}
  <Dock {deck}>{#if away}<span class="hint" role="status"><Icon name="wifi-slash" />Looking for your PC…</span>{/if}</Dock>
  {#if deck.question}
    {const { name, yes } = $derived(deck.question)}
    <Dialog title="{name}?" close={() => (deck.question = null)}>
      <p>Programs close. Save your work on the PC first.</p>
      {#snippet buttons()}
        <button type="button" onclick={() => (deck.question = null)}>Cancel</button>
        <button type="button" class="main" onclick={() => { yes(); deck.question = null }}>{name}</button>
      {/snippet}
    </Dialog>
  {/if}
</div>
