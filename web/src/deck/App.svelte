<script lang="ts">
  import { onMount } from 'svelte'
  import './app.css'
  import Control from './Control.svelte'
  import { Deck, readGauge, type Tile } from './deck.svelte.ts'
  import './deck.css'
  import Editor from './Editor.svelte'
  import Icon from './Icon.svelte'
  import type { Spot } from './layout.ts'
  import Pages from './Pages.svelte'
  import { plan } from './plan.ts'
  import { clock, day, graph, minutes, pc, percent } from './pc.svelte.ts'

  const deck = new Deck(plan)
  onMount(() => pc.start())

  const themes = ['system', 'light', 'dark'] as const
  const names = { system: 'System', light: 'Light', dark: 'Dark' }
  let theme = $state(themes.find((t) => t === localStorage.getItem('theme')) ?? 'system')
  $effect(() => {
    localStorage.setItem('theme', theme)
    document.documentElement.dataset.theme = theme
  })
  const nextTheme = () => (theme = themes[(themes.indexOf(theme) + 1) % themes.length]!)

  /** The sheet stays out of the way of the tile that it changes. */
  const left = $derived.by(() => {
    const spot = deck.current && deck.chosen ? deck.layout(deck.current)[deck.chosen] : undefined
    return spot !== undefined && spot.x + spot.w / 2 > deck.grid.cols / 2
  })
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

{#snippet face(tile: Tile, _spot: Spot)}
  {const shown = $derived(deck.shown(tile))}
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
  {:else if tile.kind === 'clock'}
    <div class="clock"><strong>{clock(pc.now)}</strong><span>{day(pc.now)}</span></div>
  {:else if tile.kind === 'stat' && tile.gauge}
    {const g = $derived(readGauge(tile.gauge))}
    <svg class="graph" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path class="under" d={graph(g.values, g.max, true)} /><path class="over" d={graph(g.values, g.max)} />
    </svg>
    <div class="stat"><span class="one-line">{tile.label}</span><strong>{g.value}<small>{g.unit}</small></strong></div>
  {:else if tile.kind === 'slider' || tile.kind === 'channel'}
    <div class="fader">
      <strong>{deck.isOn(tile) ? percent(deck.value(tile)) : 'Off'}</strong>
      <div class="rail" data-track><i class="fill"></i><i class="knob"></i></div>
      <span class="one-line">{tile.label}</span>
    </div>
  {:else if tile.kind === 'dial'}
    <div class="dial">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="42" stroke-dasharray="{arc} 999" />
        <circle class="full" cx="50" cy="50" r="42" stroke-dasharray="{deck.isOn(tile) ? arc * deck.value(tile) : 0} 999" />
      </svg>
      <div><strong>{deck.isOn(tile) ? percent(deck.value(tile)) : 'Off'}</strong><span class="one-line">{tile.label}</span></div>
    </div>
  {:else}
    <div class="plain">
      {#if tile.kind === 'folder' && tile.inside && shown.text === tile.label}
        <span class="minis">{#each tile.inside as small (small.id)}<i data-tone={small.tone}><Icon name={small.icon} /></i>{/each}</span>
      {:else}
        <span class="tile-icon"><Icon name={shown.icon} /></span>
      {/if}
      {#if tile.kind === 'toggle'}<i class="switch"></i>{/if}
      <span class="label">{shown.text}</span>
      {#if tile.does.up || tile.does.down}<span class="more"><Icon name="caret-up" /><Icon name="caret-down" /></span>{/if}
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

<div class={['app', { editing: deck.editing }]}>
  <svg class="wallpaper" viewBox="0 0 1366 1024" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <rect class="sky" width="1366" height="1024" />
    <circle class="sun" cx="980" cy="330" r="150" />
    <path class="r1" d="M0 470C180 380 300 420 470 480S820 560 1000 440s260-60 366-20v604H0z" />
    <path class="r2" d="M0 610c150-90 330-60 520 10s360 60 520-40 250-70 326-30v474H0z" />
    <path class="r3" d="M0 730c200-40 300 60 500 70s330-130 520-120 260 60 346 40v304H0z" />
    <path class="r4" d="M0 900c160-70 360-60 560-10s420 50 806-50v184H0z" />
  </svg>
  <Pages {deck} {face} {mixer} />
  <nav class="dock">
    {#if deck.editing}
      <button type="button" disabled={!deck.canUndo} onclick={() => deck.undo()}><Icon name="arrow-u-up-left" />Undo</button>
      <button type="button" onclick={() => deck.add()}><Icon name="plus" />Add tile</button>
      <button type="button" class="theme" aria-label="Theme: {names[theme]}" onclick={nextTheme}><Icon name="circle-half" />{names[theme]}</button>
      <span class="hint">{deck.tile ? 'Pull the corner to resize' : 'Tap a tile to change it, or drag it'}</span>
      <button type="button" class="main" onclick={() => deck.edit(false)}>Done</button>
    {:else}
      <div class="tabs">
        {#each deck.names as { name, icon }, n (name)}
          <button type="button" aria-current={deck.page === n ? 'page' : undefined} onclick={() => deck.go(n)}><Icon name={icon} />{name}</button>
        {/each}
      </div>
      <button type="button" disabled={deck.onMixer} onclick={() => deck.edit(true)}><Icon name="pencil-simple" />Edit</button>
    {/if}
  </nav>
  {#if deck.tile}<aside class={['sheet', { left }]}><Editor {deck} /></aside>{/if}
</div>
