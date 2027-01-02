<script lang="ts">
  // The concepts, on the real deck. On a small screen all of it is drawn smaller, like a picture of the iPad.
  import { onMount } from 'svelte'
  import App from '../deck/App.svelte'
  import { Deck, type Tile } from '../deck/deck.svelte.ts'
  import { standard } from '../deck/wallpapers.ts'
  import { pc } from '../example/pretend.svelte.ts'
  import './concepts.css'
  import Discord from './Discord.svelte'
  import Pic from './Pic.svelte'
  import { actions, type Concept, pages } from './plan.ts'
  import Spotify from './Spotify.svelte'
  import { voice } from './voice.svelte.ts'

  // Without the real tile for music, so that the concepts take its place
  const without = new Proxy(pc, {
    get(real, key) {
      if (key === 'player') return undefined
      const value: unknown = Reflect.get(real, key, real)
      return typeof value === 'function' ? value.bind(real) : value
    },
  })
  const deck = new Deck(without)
  deck.actions = actions
  deck.load({ pages, wallpaper: standard, theme: (document.documentElement.dataset.theme as 'light' | 'dark') ?? 'system', hold: 3, limits: deck.limits })
  onMount(() => pc.start())
  onMount(() => voice.start())

  let width = $state(0)
  let height = $state(0)
  const upright = $derived(height > width)
  const scale = $derived(Math.min(1, width / (upright ? 980 : 1300), height / (upright ? 1250 : 940)) || 1)
</script>

{#snippet extra(tile: Tile)}
  {const { design, says, lines } = $derived(tile as Concept)}
  {#if design === 'note'}
    <div class="note">
      <strong>{tile.label}</strong>
      <p>{says}</p>
      {#each lines ?? [] as { sure, text } (text)}<span class={{ sure }}><Pic name={sure ? 'check-circle' : 'question'} />{text}</span>{/each}
    </div>
  {:else if design === 'card' || design === 'poster' || design === 'library'}
    <Spotify look={design} />
  {:else if design}
    <Discord look={design} />
  {/if}
{/snippet}

<div class="screen" bind:clientWidth={width} bind:clientHeight={height}>
  <div class="device" style:width="{width / scale}px" style:height="{height / scale}px" style:scale>
    {#if width}<App {deck} {extra} />{/if}
  </div>
</div>
