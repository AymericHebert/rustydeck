<script lang="ts">
  import { setContext, type Snippet } from 'svelte'
  import './blocks.css'
  import Control from './Control.svelte'
  import { type Deck, readGauge, type Tile } from './deck.svelte.ts'
  import Editor from './Editor.svelte'
  import Icon from './Icon.svelte'
  import type { Spot } from './layout.ts'
  import Pages from './Pages.svelte'
  import { clock, day, graph, pc, percent } from './pc.svelte.ts'

  const { deck }: { deck: Deck } = $props()
  setContext('icons', 'fill')

  const states: Record<string, [string, string]> = { mic: ['Live', 'Muted'], quiet: ['On', 'Off'] }
</script>

<!-- The same words twice: light ones below, and dark ones that only show on the colour. So they read at every value -->
{#snippet twice(shape: string, words: Snippet, level?: number)}
  {@render words()}
  <div class={['colour', shape]} aria-hidden="true">{#if level !== undefined}<i class="beat" style:--level={level}></i>{/if}{@render words()}</div>
{/snippet}

{#snippet face(tile: Tile, _spot: Spot)}
  {const shown = $derived(deck.shown(tile))}
  {#snippet words()}
    <strong class="huge">{deck.isOn(tile) ? percent(deck.value(tile)) : 'Off'}</strong>
    <span class="label one-line">{tile.label}</span>
  {/snippet}
  {#if tile.kind === 'media'}
    <img class="cover" src={pc.song.cover} alt="" />
    <div class="words"><strong>{pc.song.title}</strong><span class="one-line">{pc.song.artist}</span></div>
    <div class="transport">
      <button type="button" aria-label="Previous" onclick={() => pc.skip(-1)}><Icon name="skip-back" /></button>
      <button type="button" aria-label={pc.playing ? 'Pause' : 'Play'} onclick={() => (pc.playing = !pc.playing)}><Icon name={pc.playing ? 'pause' : 'play'} /></button>
      <button type="button" aria-label="Next" onclick={() => pc.skip(1)}><Icon name="skip-forward" /></button>
    </div>
    <Control class="seek" label="Position" value={pc.position / pc.song.length} axis="sideways" set={(v) => (pc.position = v * pc.song.length)}>
      <i data-track></i>
    </Control>
  {:else if tile.kind === 'clock'}
    <div class="clock"><strong>{clock(pc.now)}</strong><span>{day(pc.now)}</span></div>
  {:else if tile.kind === 'stat' && tile.gauge}
    {const g = $derived(readGauge(tile.gauge))}
    <svg class="graph" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={graph(g.values, g.max, true)} /></svg>
    <strong class="huge">{g.value}<small>{g.unit}</small></strong><span class="label">{tile.label}</span>
  {:else if tile.kind === 'slider' || tile.kind === 'channel'}
    {@render twice('flood', words)}
  {:else if tile.kind === 'dial'}
    {@render twice('sweep', words)}
  {:else}
    <i class="wipe"></i>
    <span class="tile-icon"><Icon name={shown.icon} /></span>
    {#if tile.does.up || tile.does.down}<span class="more"><Icon name="caret-up" /><Icon name="caret-down" /></span>{/if}
    <span class="label">
      {shown.text}
      {#if states[tile.id]}<b>{states[tile.id]![deck.isOn(tile) ? 0 : 1]}</b>{/if}
    </span>
  {/if}
{/snippet}

{#snippet mixer()}
  <div class="mixer">
    <Control class="balance" label="Balance between game and chat" value={pc.chatmix} axis="sideways" set={(v) => (pc.chatmix = Math.abs(v - 0.5) < 0.02 ? 0.5 : v)}>
      <span>Game</span><span>Chat</span>
    </Control>
    <div class="headset"><Icon name="headphones" /><strong>{pc.battery}%</strong></div>
    {#each [...pc.channels, pc.master] as channel (channel.name)}
      <div class="column" data-tone={channel.tone} data-muted={channel.muted || undefined}>
        {#snippet words()}
          <strong class="huge">{percent(channel.volume)}</strong>
          <b>{channel.name}</b>
          <span class="one-line">{channel.apps.join(', ')}</span>
        {/snippet}
        <Control class="whole" label={channel.name} value={channel.volume} set={(v) => (channel.volume = v)}>
          {@render twice('flood', words, channel.level)}
        </Control>
        <button type="button" aria-label="Mute {channel.name}" aria-pressed={channel.muted} onclick={() => (channel.muted = !channel.muted)}>
          <Icon name={channel.muted ? 'speaker-slash' : 'speaker-high'} />
        </button>
      </div>
    {/each}
  </div>
{/snippet}

<div class={['design blocks', { editing: deck.editing }]}>
  <Pages {deck} gap={5} pad={0} {face} {mixer} />
  <nav class="foot">
    {#if deck.editing}
      {#if deck.tile}<Editor {deck} />{:else}<p>Tap a tile to change it, drag it to move it, or pull its corner.</p>{/if}
      <div class="tools">
        <button type="button" disabled={!deck.canUndo} onclick={() => deck.undo()}><Icon name="arrow-u-up-left" />Undo</button>
        <button type="button" onclick={() => deck.add()}><Icon name="plus" />Add</button>
        <button type="button" class="main" onclick={() => deck.edit(false)}>Done</button>
      </div>
    {:else}
      {#each deck.names as { name }, n (name)}
        <button type="button" class="word" aria-current={deck.page === n ? 'page' : undefined} onclick={() => deck.go(n)}>{name}</button>
      {/each}
      <button type="button" class="word last" disabled={deck.onMixer} onclick={() => deck.edit(true)}>Edit</button>
    {/if}
  </nav>
</div>
