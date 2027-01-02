<script lang="ts">
  // A pretend PC, for trying the design without a real one. The dial exists only here so far.
  import { onMount } from 'svelte'
  import App from '../deck/App.svelte'
  import { Deck, type Tile } from '../deck/deck.svelte.ts'
  import { usual } from '../deck/gauges.ts'
  import { standard } from '../deck/wallpapers.ts'
  import { percent } from '../deck/format.ts'
  import { actions, pages } from './plan.ts'
  import { pc } from './pretend.svelte.ts'

  const deck = new Deck(pc)
  deck.actions = actions
  deck.load({ pages, wallpaper: standard, theme: 'system', hold: 1, limits: usual })
  onMount(() => pc.start())

  /** Three quarters of a circle with radius 42. */
  const arc = 2 * Math.PI * 42 * 0.75
</script>

{#snippet extra(tile: Tile)}
  {#if tile.kind === 'dial'}
    <div class="dial">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="42" stroke-dasharray="{arc} 999" />
        <circle class="full" cx="50" cy="50" r="42" stroke-dasharray="{deck.pc.isOn(tile) ? arc * deck.pc.value(tile) : 0} 999" />
      </svg>
      <div><strong>{deck.pc.isOn(tile) ? percent(deck.pc.value(tile)) : 'Off'}</strong><span class="one-line">{tile.label}</span></div>
    </div>
  {/if}
{/snippet}

<App {deck} {extra} />
