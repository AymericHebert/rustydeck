<script lang="ts">
  // A pretend PC, to see the parts of the design that the real deck can't fill yet: music, stats and the mixer.
  import { onMount } from 'svelte'
  import App from '../deck/App.svelte'
  import Control from '../deck/Control.svelte'
  import { Deck, type Tile } from '../deck/deck.svelte.ts'
  import { standard } from '../deck/wallpapers.ts'
  import { minutes, percent } from '../deck/format.ts'
  import Icon from '../deck/Icon.svelte'
  import { actions, type Example, pages } from './plan.ts'
  import { graph, pc } from './pretend.svelte.ts'

  const deck = new Deck(pc, { mixer: true })
  deck.actions = actions
  deck.load({ pages, wallpaper: standard, theme: 'system', hold: 1 })
  onMount(() => pc.start())

  /** Three quarters of a circle with radius 42. */
  const arc = 2 * Math.PI * 42 * 0.75
</script>

{#snippet transport()}
  <div class="transport">
    <button type="button" aria-label="Previous" onclick={() => pc.skip(-1)}><Icon name="skip-back" /></button>
    <button type="button" class="play" aria-label={pc.playing ? 'Pause' : 'Play'} onclick={() => (pc.playing = !pc.playing)}>
      <Icon name={pc.playing ? 'pause' : 'play'} />
    </button>
    <button type="button" aria-label="Next" onclick={() => pc.skip(1)}><Icon name="skip-forward" /></button>
  </div>
{/snippet}

{#snippet extra(tile: Tile)}
  {const gauge = $derived((tile as Example).gauge)}
  {#if tile.kind === 'media'}
    <img class="haze" src={pc.song.cover} alt="" />
    <div class="playing">
      <img class="cover" src={pc.song.cover} alt="" />
      <div class="song">
        <strong class="one-line">{pc.song.title}</strong>
        <span class="one-line">{pc.song.artist}</span>
      </div>
      <div class="seeking">
        <Control class="seek" label="Position" value={pc.position / pc.song.length} axis="sideways" set={(v) => (pc.position = v * pc.song.length)}>
          <i class="line" data-track></i>
        </Control>
        <div class="times"><span>{minutes(pc.position)}</span><span>{minutes(pc.song.length)}</span></div>
      </div>
      {@render transport()}
    </div>
  {:else if tile.kind === 'stat' && gauge}
    {const g = $derived(pc.readGauge(gauge))}
    <svg class="graph" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path class="under" d={graph(g.values, g.max, true)} /><path class="over" d={graph(g.values, g.max)} />
    </svg>
    <div class="stat"><span class="one-line">{tile.label}</span><strong>{g.value}<small>{g.unit}</small></strong></div>
  {:else if tile.kind === 'dial'}
    <div class="dial">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="42" stroke-dasharray="{arc} 999" />
        <circle class="full" cx="50" cy="50" r="42" stroke-dasharray="{deck.pc.isOn(tile) ? arc * deck.pc.value(tile) : 0} 999" />
      </svg>
      <div><strong>{deck.pc.isOn(tile) ? percent(deck.pc.value(tile)) : 'Off'}</strong><span class="one-line">{tile.label}</span></div>
    </div>
  {/if}
{/snippet}

{#snippet mixer()}
  <div class="mixer">
    <div class="pane top">
      <span>Game</span>
      <Control class="across" label="Balance between game and chat" value={pc.chatmix} axis="sideways" set={(v) => (pc.chatmix = Math.abs(v - 0.5) < 0.02 ? 0.5 : v)}>
        <i class="line middle" data-track></i>
      </Control>
      <span>Chat</span>
      <hr />
      <button type="button" aria-label="Mute everything" aria-pressed={pc.master.muted} onclick={() => (pc.master.muted = !pc.master.muted)}>
        <Icon name={pc.master.muted ? 'speaker-slash' : 'speaker-high'} />
      </button>
      <b>Master</b>
      <Control class="across" label="Master" value={pc.master.volume} axis="sideways" set={(v) => (pc.master.volume = v)}>
        <i class="line" data-track></i>
      </Control>
      <span class="number">{percent(pc.master.volume)}</span>
      <hr />
      <Icon name="headphones" /><span class="number">{pc.battery}%</span>
    </div>
    {#each pc.channels as channel (channel.name)}
      <div class="pane column" data-tone={channel.tone} data-muted={channel.muted || undefined}>
        <Control class="tall-fader" label={channel.name} value={channel.volume} set={(v) => (channel.volume = v)}>
          <b>{channel.name}</b>
          <span class="number">{percent(channel.volume)}</span>
          <div class="rail" data-track><i class="fill"></i><i class="level" style:--level={channel.level}></i><i class="knob"></i></div>
        </Control>
        <button type="button" aria-label="Mute {channel.name}" aria-pressed={channel.muted} onclick={() => (channel.muted = !channel.muted)}>
          <Icon name={channel.muted ? 'speaker-slash' : 'speaker-high'} />
        </button>
        <p class="one-line">{channel.apps.join(', ') || 'Microphone'}</p>
      </div>
    {/each}
  </div>
{/snippet}

<App {deck} {extra} {mixer} />
