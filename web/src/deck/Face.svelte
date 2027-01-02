<script lang="ts">
  // What is on a tile, on the iPad and in the PC's window.
  import { onMount, type Snippet } from 'svelte'
  import type { Deck, Tile } from './deck.svelte.ts'
  import { clock, day, percent } from './format.ts'
  import Icon from './Icon.svelte'
  import { closed } from './mixer.svelte.ts'
  import Music from './Music.svelte'
  import Stat from './Stat.svelte'
  import Voice from './Voice.svelte'

  interface Props { deck: Deck; tile: Tile; /** Draws the kinds of tile that this file doesn't know */ extra?: Snippet<[Tile]> }
  const { deck, tile, extra }: Props = $props()

  const url = (id: string) => deck.pc.tools?.url(id)
  const shown = $derived(deck.shown(tile))
  const own = $derived(tile.picture && shown.icon === tile.icon ? url(tile.picture) : undefined)

  const mix = $derived(tile.channel ? deck.pc.mix : undefined)

  let now = $state(new Date())
  onMount(() => {
    if (tile.kind !== 'clock') return
    const timer = setInterval(() => (now = new Date()), 1000)
    return () => clearInterval(timer)
  })
</script>

{#if tile.kind === 'clock'}
  <div class="clock"><strong>{clock(now)}</strong><span>{day(now)}</span></div>
{:else if mix && mix.state !== 'ready'}
  {#if mix.state !== 'unknown'}
    <div class="plain absent">
      <Icon name={mix.state === 'closed' || mix.state === 'starting' ? 'sliders-horizontal' : 'warning'} />
      <span><b>{closed[mix.state].title}</b>{#if mix.state === 'closed' && mix.startable}<br />Tap to start it{/if}</span>
    </div>
  {/if}
{:else if tile.kind === 'slider' || tile.kind === 'channel'}
  <div class="fader">
    <strong>{deck.pc.isOn(tile) ? percent(deck.pc.value(tile)) : 'Off'}</strong>
    <div class="rail" data-track><i class="fill"></i>{#if mix && tile.channel}<i class="level" style:--level={mix.level(tile.channel)}></i>{/if}<i class="knob"></i></div>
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
{:else if tile.kind === 'stat' && deck.pc.measured}
  <Stat {tile} shown={deck.pc.measured(tile)} />
{:else if tile.kind === 'media' && deck.pc.player}
  <Music {deck} player={deck.pc.player} />
{:else if tile.kind === 'voice'}
  <Voice {deck} />
{:else}
  {@render extra?.(tile)}
{/if}
