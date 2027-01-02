<script lang="ts">
  // What a tile does under a finger. deck.css gives it its look, through the attributes set here.
  import type { Snippet } from 'svelte'
  import Control from './Control.svelte'
  import { type Deck, type Gesture, type Tile } from './deck.svelte.ts'
  import type { Spot } from './layout.ts'
  import { percent } from './format.ts'
  import { closed } from './mixer.svelte.ts'
  import { type Holding, touch } from './touch.ts'

  interface Props { deck: Deck; tile: Tile; spot: Spot; children: Snippet }
  const { deck, tile, spot, children }: Props = $props()

  let pressed = $state(false)
  let x = $state(0)
  let y = $state(0)
  let holding = $state<Holding>(null)
  const notice = $derived(deck.notices[tile.id])
  const on = $derived(deck.pc.isOn(tile))
  const look = $derived({
    class: 'tile',
    'data-kind': tile.kind,
    'data-tone': tile.tone,
    'data-size': `${spot.w}x${spot.h}`,
    'data-state': notice?.state,
    'data-on': on || undefined,
    'data-background': tile.background === 'glass' || (tile.background === 'picture' && !tile.picture) ? undefined : tile.background,
  })
  const can = (gesture: Gesture) => (tile.does[gesture] || (gesture === 'tap' && tile.kind === 'folder') ? () => deck.act(tile, gesture) : undefined)
  /** Without rustymix, a tile of its mixer is no slider */
  const mix = $derived(tile.channel ? deck.pc.mix : undefined)
  const away = $derived(mix && mix.state !== 'ready' ? mix.state : undefined)
  const holdFor = $derived(deck.hold * 1000)
  const value = $derived(deck.pc.value(tile))
  const text = $derived(on ? String(percent(value)) : 'Off')
</script>

<!-- A line runs around the tile, and closes when the hold counts -->
{#snippet ring()}
  {#if holding}
    <svg class="holding" data-holding={holding} style:--hold="{holdFor}ms" aria-hidden="true"><rect pathLength="1" /></svg>
  {/if}
{/snippet}

{#if away}
  <button {...look} type="button" aria-label="{tile.label}: {away === 'unknown' ? '' : closed[away].title}" disabled={away !== 'closed' || !mix?.startable} onclick={() => mix?.start()}>{@render children()}</button>
{:else if tile.kind === 'slider' || tile.kind === 'dial' || tile.kind === 'channel'}
  <Control
    {...look}
    label={tile.label}
    {value}
    {text}
    axis={tile.kind === 'dial' ? 'turn' : 'up'}
    tap={mix && tile.channel ? () => mix.mute(tile.channel!) : can('tap')}
    hold={can('hold')}
    {holdFor}
    holding={(now) => (holding = now)}
    set={(v) => deck.pc.setValue(tile, v)}
  >
    {@render children()}
    {@render ring()}
  </Control>
{:else if tile.kind === 'button' || tile.kind === 'toggle' || tile.kind === 'folder'}
  <button
    {...look}
    type="button"
    aria-label={tile.label}
    aria-pressed={tile.kind === 'toggle' ? on : undefined}
    data-pressed={pressed || undefined}
    style:--x="{x}px"
    style:--y="{y}px"
    {@attach touch(() => ({
      press: (down, px, py) => {
        pressed = down
        if (down) [x, y] = [px, py]
      },
      tap: can('tap'),
      hold: can('hold'),
      holdFor,
      holding: (now) => (holding = now),
      swipe: tile.does.up || tile.does.down ? (way) => deck.act(tile, way) : undefined,
    }))}
  >
    {@render children()}
    {@render ring()}
  </button>
{:else}
  <div {...look} role="group" aria-label={tile.label}>{@render children()}</div>
{/if}
