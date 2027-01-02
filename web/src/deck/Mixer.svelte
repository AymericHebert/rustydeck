<script lang="ts">
  // A whole page with everything in rustymix: the volumes, the ChatMix, the headset, and the apps to move between the categories.
  import Closed from './Closed.svelte'
  import Control from './Control.svelte'
  import type { Deck } from './deck.svelte.ts'
  import { percent } from './format.ts'
  import Icon from './Icon.svelte'
  import { allChannels, type Channel, channels, type Sound } from './mixer.svelte.ts'
  import { touch } from './touch.ts'

  const { deck }: { deck: Deck } = $props()
  const mix = $derived(deck.pc.mix)

  const columns = allChannels.filter((c) => c !== 'master')
  const mute = (of: Channel, muted: boolean) => (of === 'mic' ? (muted ? 'microphone-slash' : 'microphone') : muted ? 'speaker-slash' : 'speaker-high')
  const battery = (level: number) => (level > 87 ? 'full' : level > 62 ? 'high' : level > 37 ? 'medium' : level > 12 ? 'low' : 'empty')

  /** Where the finger has the ChatMix. It stops in the middle, and has to come out of there again. */
  let turning = $state<number | null>(null)
  function turn(to: number) {
    turning = to
    mix?.setBalance(to)
  }

  let root = $state<HTMLElement>()
  /** The app under a finger, and where its upper left corner is drawn */
  let held = $state<{ app: Sound; from: Channel; to: Channel | null; x: number; y: number; w: number } | null>(null)

  /** The PC's window shows the iPad smaller than it is. */
  const shrunk = () => root!.getBoundingClientRect().width / root!.offsetWidth || 1
  function under(x: number): Channel | null {
    const column = [...root!.querySelectorAll<HTMLElement>('.column')].find((c) => {
      const box = c.getBoundingClientRect()
      return x >= box.left && x <= box.right
    })
    return (column?.dataset.channel as Channel | undefined) ?? null
  }
  function carry(app: Sound, from: Channel, chip: HTMLElement, dx: number, dy: number, e: PointerEvent) {
    const scale = shrunk()
    if (held?.app.key !== app.key) {
      const [all, box] = [root!.getBoundingClientRect(), chip.getBoundingClientRect()]
      held = { app, from, to: null, x: (box.left - all.left) / scale, y: (box.top - all.top) / scale, w: chip.offsetWidth }
    }
    held.x += dx / scale
    held.y += dy / scale
    const to = under(e.clientX)
    held.to = to === 'mic' || to === from ? null : to
  }
  function drop() {
    if (held?.to) mix?.move(held.app.key, held.to)
    held = null
  }
</script>

{#snippet what(app: Sound)}
  {const picture = $derived(app.icon ? deck.pc.tools?.app(app.key) : undefined)}
  <span class="app-icon">{#if picture}<img src={picture} alt="" />{:else}<Icon name="app-window" />{/if}</span>
  <span class="one-line">{app.name}</span>
  {#if app.playing}<i class="plays"></i>{/if}
{/snippet}

{#if mix?.state === 'ready'}
  {const silent = $derived(mix.muted('master'))}
  <div class="mixer" bind:this={root}>
    <div class="pane top">
      <button type="button" aria-label="Mute everything" aria-pressed={silent} onclick={() => mix.mute('master')}><Icon name={mute('master', silent)} /></button>
      <b>Master</b>
      <Control class="across" label="Master" value={mix.volume('master')} text={silent ? 'Off' : undefined} axis="sideways" set={(v) => mix.setVolume('master', v)}>
        <i class="groove" data-track></i>
      </Control>
      <span class="number">{silent ? 'Off' : percent(mix.volume('master'))}</span>
      <hr />
      <div class="chatmix">
        <span>Game</span>
        {#if mix.wheel}
          <button
            type="button"
            class="wheel"
            aria-label="ChatMix, set with the wheel on the headset"
            style:--value={mix.balance}
            onclick={() => deck.say('The wheel on your headset sets this. Turn it, or switch it off in rustymix.')}
          ><i></i></button>
        {:else}
          <Control class="across" label="ChatMix" value={turning ?? mix.balance} axis="sideways" set={turn} done={() => (turning = null)}><i class="groove middle" data-track></i></Control>
        {/if}
        <span>Chat</span>
      </div>
      {#if mix.headset}
        {const { level, charging } = $derived(mix.headset)}
        <hr />
        <div class="headset">
          <Icon name="headphones" />
          {#if level === null}<span>Off</span>{:else}<Icon name="battery-{charging ? 'charging' : battery(level)}" /><span>{level}%</span>{/if}
        </div>
      {/if}
    </div>
    {#each columns as id (id)}
      {const { name, tone } = channels[id]}
      {const muted = $derived(mix.muted(id))}
      <div
        role="group"
        class={['pane', 'column', { target: held?.to === id }]}
        aria-label={name}
        data-channel={id}
        data-tone={tone}
        data-muted={muted || undefined}
      >
        <Control class="tall-fader" label={name} value={mix.volume(id)} text={muted ? 'Off' : undefined} set={(v) => mix.setVolume(id, v)}>
          <b>{name}</b>
          <span class="number">{muted ? 'Off' : percent(mix.volume(id))}</span>
          <div class="rail" data-track><i class="fill"></i><i class="level" style:--level={mix.level(id)}></i><i class="knob"></i></div>
        </Control>
        <button type="button" aria-label="Mute {name}" aria-pressed={muted} onclick={() => mix.mute(id)}><Icon name={mute(id, muted)} /></button>
        <div class="apps" data-keeps-finger>
          {#if id !== 'mic'}
            {#each mix.inside(id) as app (app.key)}
              <div
                class={['app-chip', { away: held?.app.key === app.key }]}
                role="group"
                aria-label={app.name}
                {@attach touch(() => ({ slide: (dx, dy, e) => carry(app, id, e.currentTarget as HTMLElement, dx, dy, e), end: drop, ways: 'sideways' }))}
              >{@render what(app)}</div>
            {:else}
              <p>{deck.editing ? 'Apps show on the iPad' : 'No apps'}</p>
            {/each}
          {/if}
        </div>
      </div>
    {/each}
    {#if held}
      <div class="app-chip carried" data-tone={channels[held.from].tone} style:translate="{held.x}px {held.y}px" style:width="{held.w}px">{@render what(held.app)}</div>
    {/if}
  </div>
{:else if mix && mix.state !== 'unknown'}
  <div class="mixer-closed"><div class="pane"><Closed {mix} state={mix.state} /></div></div>
{/if}
