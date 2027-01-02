<script lang="ts">
  // The concepts, on the real deck. On a small screen all of it is drawn smaller, like a picture of the iPad.
  import { onMount } from 'svelte'
  import App from '../deck/App.svelte'
  import { Deck, type Page, type Tile } from '../deck/deck.svelte.ts'
  import { standard } from '../deck/wallpapers.ts'
  import { pc } from '../example/pretend.svelte.ts'
  import './concepts.css'
  import Discord from './Discord.svelte'
  import Pic from './Pic.svelte'
  import { actionsOf, type Concept } from './plan.ts'
  import Machine from './Machine.svelte'
  import Options from './Options.svelte'
  import { machine, own } from './machine.svelte.ts'
  import Spotify from './Spotify.svelte'
  import { voice } from './voice.svelte.ts'

  const { pages }: { pages: Page[] } = $props()

  // Without the real tiles for music and stats, so that the concepts take their place
  const without = new Proxy(pc, {
    get(real, key) {
      if (key === 'player' || key === 'measured') return undefined
      const value: unknown = Reflect.get(real, key, real)
      return typeof value === 'function' ? value.bind(real) : value
    },
  })
  const deck = new Deck(without)
  // svelte-ignore state_referenced_locally
  deck.actions = actionsOf(pages)
  // svelte-ignore state_referenced_locally
  deck.load({ pages, wallpaper: standard, theme: (document.documentElement.dataset.theme as 'light' | 'dark') ?? 'system', hold: 3 })
  onMount(() => pc.start())
  onMount(() => voice.start())
  onMount(() => machine.start())

  let width = $state(0)
  let height = $state(0)
  const upright = $derived(height > width)
  const scale = $derived(Math.min(1, width / (upright ? 980 : 1300), height / (upright ? 1250 : 940)) || 1)
</script>

{#snippet extra(tile: Tile)}
  {const { look, says, lines, card } = $derived(tile as Concept)}
  {#if look === 'note'}
    <div class="note">
      <strong>{tile.label}</strong>
      <p>{says}</p>
      {#each lines ?? [] as { sure, text } (text)}<span class={{ sure }}><Pic name={sure ? 'check-circle' : 'question'} />{text}</span>{/each}
    </div>
  {:else if card || look === 'own'}
    <Machine card={card ?? own} />
  {:else if look === 'options'}
    <Options />
  {:else if look === 'card' || look === 'poster' || look === 'library'}
    <Spotify {look} />
  {:else if look}
    <Discord {look} />
  {/if}
{/snippet}

<div class="screen" bind:clientWidth={width} bind:clientHeight={height}>
  <div class="device" style:width="{width / scale}px" style:height="{height / scale}px" style:scale>
    {#if width}<App {deck} {extra} />{/if}
  </div>
</div>
