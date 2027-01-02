<script lang="ts">
  // The concepts, on the real deck. On a small screen all of it is drawn smaller, like a picture of the iPad.
  import { onMount } from 'svelte'
  import App from '../deck/App.svelte'
  import { Deck, type Tile } from '../deck/deck.svelte.ts'
  import Music from '../deck/Music.svelte'
  import { standard } from '../deck/wallpapers.ts'
  import { pc } from '../example/pretend.svelte.ts'
  import Closed from './Closed.svelte'
  import './concepts.css'
  import Mixer from './Mixer.svelte'
  import { mixer } from './mixer.svelte.ts'
  import { actions, type Concept, pages } from './plan.ts'
  import Single from './Single.svelte'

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
  onMount(() => mixer.start())
  const start = { '#b': 1, '#tiles': 2, '#closed': 3 }[location.hash]
  if (start) deck.go(start)

  let width = $state(0)
  let height = $state(0)
  const upright = $derived(height > width)
  const scale = $derived(Math.min(1, width / (upright ? 980 : 1300), height / (upright ? 1250 : 940)) || 1)
</script>

{#snippet extra(tile: Tile)}
  {const { design, of = '' } = $derived(tile as Concept)}
  {#if design === 'mixer'}<Mixer look={of} say={(text) => deck.say(text)} />
  {:else if design === 'single'}<Single {of} />
  {:else if design === 'why'}<Closed why={of as 'closed'} big={false} />
  {:else}<Music {deck} player={pc.player} />{/if}
{/snippet}

<div class="screen" bind:clientWidth={width} bind:clientHeight={height}>
  <div class="device" style:width="{width / scale}px" style:height="{height / scale}px" style:scale>
    {#if width}<App {deck} {extra} />{/if}
  </div>
</div>
