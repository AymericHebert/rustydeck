<script lang="ts">
  import { setContext } from 'svelte'
  import './console.css'
  import Control from './Control.svelte'
  import { type Deck, readGauge, type Tile } from './deck.svelte.ts'
  import Editor from './Editor.svelte'
  import Icon from './Icon.svelte'
  import type { Spot } from './layout.ts'
  import Pages from './Pages.svelte'
  import { clock, day, type Gauge, graph, minutes, pc, percent } from './pc.svelte.ts'
  import type { Tone } from './deck.svelte.ts'

  const { deck }: { deck: Deck } = $props()
  setContext('icons', 'bold')

  const small: Gauge[] = ['cpu', 'gpu', 'temperature']
  const echo = (label: string, tone: Tone, read: () => number) => (on: boolean) =>
    (deck.touched = on ? { label, tone, value: String(percent(read())) } : null)
  /** Changes a value, and keeps the big screen showing it. */
  function turn(label: string, tone: Tone, v: number, set: (v: number) => void) {
    set(v)
    deck.touched = { label, tone, value: String(percent(v)) }
  }
</script>

{#snippet face(tile: Tile, _spot: Spot)}
  {#if tile.kind === 'media'}
    <div class="player">
      <div class="glassy">
        <img src={pc.song.cover} alt="" />
        <div class="song"><strong class="one-line">{pc.song.title}</strong><span class="one-line">{pc.song.artist}</span></div>
        <Control class="seek" label="Position" value={pc.position / pc.song.length} axis="sideways" set={(v) => (pc.position = v * pc.song.length)}>
          <i data-track></i><span>{minutes(pc.position)}</span><span>{minutes(pc.song.length)}</span>
        </Control>
      </div>
      <div class="transport">
        <button type="button" class="key" aria-label="Previous" onclick={() => pc.skip(-1)}><Icon name="skip-back" /></button>
        <button type="button" class="key" data-hot aria-label={pc.playing ? 'Pause' : 'Play'} onclick={() => (pc.playing = !pc.playing)}>
          <Icon name={pc.playing ? 'pause' : 'play'} />
        </button>
        <button type="button" class="key" aria-label="Next" onclick={() => pc.skip(1)}><Icon name="skip-forward" /></button>
      </div>
    </div>
  {:else if tile.kind === 'clock'}
    <div class="glassy stat"><strong>{clock(pc.now)}</strong></div>
  {:else if tile.kind === 'stat' && tile.gauge}
    {const g = $derived(readGauge(tile.gauge))}
    <div class="glassy stat">
      <span class="one-line">{tile.label}</span><strong>{g.value}<small>{g.unit}</small></strong>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={graph(g.values, g.max)} /></svg>
    </div>
  {:else if tile.kind === 'slider' || tile.kind === 'channel'}
    <div class="slot"><div class="groove" data-track><i class="cap"></i></div></div>
    <span class="label one-line">{tile.label}</span>
  {:else if tile.kind === 'dial'}
    <div class="knob-place"><i class="lights"></i><i class="knob" data-track><i></i></i></div>
    <span class="label one-line">{tile.label}</span>
  {:else}
    <i class="lamp"></i>
    <span class="tile-icon"><Icon name={deck.shown({ ...tile, id: tile.id === 'mic' ? 'mic' : '' }).icon} /></span>
    <span class="label">{tile.label}</span>
  {/if}
{/snippet}

{#snippet mixer()}
  <div class="mixer">
    {#each [...pc.channels, pc.master] as channel (channel.name)}
      {const { name, tone } = $derived(channel)}
      <div class="channel" data-tone={tone} data-muted={channel.muted || undefined}>
        <div class="glassy tag"><b>{name}</b><span>{channel.muted ? 'Off' : percent(channel.volume)}</span><small class="one-line">{channel.apps.join(', ')}</small></div>
        <Control
          class="long"
          label={name}
          value={channel.volume}
          set={(v) => turn(name, tone, v, (to) => (channel.volume = to))}
          moving={echo(name, tone, () => channel.volume)}
        >
          <div class="scale"></div>
          <div class="groove" data-track><i class="cap"></i></div>
          <div class="meter"><i style:--level={channel.level * channel.volume}></i></div>
        </Control>
        <button type="button" class="key mute" aria-label="Mute {name}" aria-pressed={channel.muted} onclick={() => (channel.muted = !channel.muted)}>
          <i class="lamp"></i>Mute
        </button>
      </div>
    {/each}
    <div class="blend">
      <span>Game</span>
      <Control
        class="cross"
        label="Balance between game and chat"
        value={pc.chatmix}
        axis="sideways"
        set={(v) => turn('Chat', 'blue', Math.abs(v - 0.5) < 0.02 ? 0.5 : v, (to) => (pc.chatmix = to))}
        moving={echo('Chat', 'blue', () => pc.chatmix)}
      >
        <div class="groove flat" data-track><i class="cap"></i></div>
      </Control>
      <span>Chat</span>
    </div>
  </div>
{/snippet}

<div class={['design console', { editing: deck.editing }]}>
  <header class="screen">
    {#if deck.editing && deck.tile}
      <Editor {deck} />
    {:else if deck.editing}
      <div class="say"><strong>Edit {deck.current?.name}</strong><span>Tap a key to change it. Drag it to move it. Pull its corner to resize it.</span></div>
    {:else if deck.touched}
      <div class="big" data-tone={deck.touched.tone}>
        <strong>{deck.touched.label}</strong><b>{deck.touched.value}</b>
        <i class="bar" style:--value={Number(deck.touched.value) / 100}></i>
      </div>
    {:else if deck.notice}
      <div class="say" data-state={deck.notice.state}>
        <strong>{deck.notice.text}</strong>
        <span>{{ running: 'Working…', done: 'Done', failed: 'This did not work' }[deck.notice.state]}</span>
      </div>
    {:else}
      <div class="idle">
        <div class="time"><strong>{clock(pc.now)}</strong><span>{day(pc.now)}</span></div>
        {#each small as id (id)}
          {const g = $derived(readGauge(id))}
          <div class="gauge">
            <span>{g.name}</span><strong>{g.value}<small>{g.unit}</small></strong>
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={graph(g.values, g.max)} /></svg>
          </div>
        {/each}
        <div class="gauge head"><span>Headset</span><strong>{pc.battery}<small>%</small></strong><i style:--value={pc.battery / 100}></i></div>
      </div>
    {/if}
  </header>
  <nav class="pills">
    {#if deck.editing}
      <button type="button" class="pill" disabled={!deck.canUndo} onclick={() => deck.undo()}>Undo</button>
      <button type="button" class="pill" onclick={() => deck.add()}>Add key</button>
      <button type="button" class="pill" aria-current="true" onclick={() => deck.edit(false)}>Done</button>
    {:else}
      {#each deck.names as { name }, n (name)}
        <button type="button" class="pill" aria-current={deck.page === n ? 'page' : undefined} onclick={() => deck.go(n)}>{name}</button>
      {/each}
      <button type="button" class="key edit" aria-label="Edit" disabled={deck.onMixer} onclick={() => deck.edit(true)}><Icon name="pencil-simple" /></button>
    {/if}
  </nav>
  <Pages {deck} gap={16} pad={28} {face} {mixer} />
</div>
