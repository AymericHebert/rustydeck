<script lang="ts">
  // What a tile does under a finger. How it looks is up to each design, through the attributes set here.
  import type { Snippet } from 'svelte'
  import Control from './Control.svelte'
  import { type Deck, type Gesture, type Tile } from './deck.svelte.ts'
  import type { Spot } from './layout.ts'
  import { percent } from './pc.svelte.ts'
  import { touch } from './touch.ts'

  interface Props { deck: Deck; tile: Tile; spot: Spot; children: Snippet }
  const { deck, tile, spot, children }: Props = $props()

  let pressed = $state(false)
  let x = $state(0)
  let y = $state(0)
  const notice = $derived(deck.notice?.tile === tile.id ? deck.notice : null)
  const on = $derived(deck.isOn(tile))
  const look = $derived({
    class: 'tile',
    'data-kind': tile.kind,
    'data-tone': tile.tone,
    'data-size': `${spot.w}x${spot.h}`,
    'data-state': notice?.state,
    'data-on': on || undefined,
  })
  const can = (gesture: Gesture) => (tile.does[gesture] ? () => deck.act(tile, gesture) : undefined)
  const value = $derived(deck.value(tile))
  const text = $derived(on ? String(percent(value)) : 'Off')
  const show = () => (deck.touched = { label: tile.label, value: String(percent(deck.value(tile))), tone: tile.tone })
</script>

{#if tile.kind === 'slider' || tile.kind === 'dial' || tile.kind === 'channel'}
  <Control
    {...look}
    label={tile.label}
    {value}
    {text}
    axis={tile.kind === 'dial' ? 'turn' : 'up'}
    tap={can('tap')}
    hold={can('hold')}
    moving={(moving) => (moving ? show() : (deck.touched = null))}
    set={(v) => {
      deck.setValue(tile, v)
      show()
    }}
  >
    {@render children()}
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
      swipe: tile.does.up || tile.does.down ? (way) => deck.act(tile, way) : undefined,
    }))}
  >
    {@render children()}
  </button>
{:else}
  <div {...look}>{@render children()}</div>
{/if}
