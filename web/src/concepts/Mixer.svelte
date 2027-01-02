<script lang="ts">
  // The whole mixer, in two arrangements: the apps below the faders, or beside them.
  import Control from '../deck/Control.svelte'
  import { percent } from '../deck/format.ts'
  import Apps from './Apps.svelte'
  import Closed from './Closed.svelte'
  import { MIC, mixer } from './mixer.svelte.ts'
  import Pic from './Pic.svelte'

  const { look, say }: { look: string; say: (text: string) => void } = $props()
  const { master } = $derived(mixer)

  let root = $state<HTMLElement>()
  let target = $state<string | null>(null)
  let carrying = $state<string | null>(null)
  function under(x: number) {
    const columns = [...(root?.querySelectorAll<HTMLElement>('.column') ?? [])]
    return columns.find((c) => {
      const box = c.getBoundingClientRect()
      return x >= box.left && x <= box.right
    })?.dataset.channel
  }
  function over(x: number | null, app?: string) {
    target = x === null ? null : (under(x) ?? null)
    carrying = x === null ? null : (mixer.apps.find((a) => a.id === app)?.in ?? null)
  }
  const wheel = () => say('The wheel on your headset sets this. Turn it, or switch it off in rustymix.')
</script>

{#if mixer.running}
  <div class={['mixer', 'concept', look]} bind:this={root}>
    <div class="pane top">
      <button type="button" aria-label="Mute everything" aria-pressed={master.muted} onclick={() => (master.muted = !master.muted)}>
        <Pic name={master.muted ? 'speaker-slash' : 'speaker-high'} />
      </button>
      <b>Master</b>
      <Control class="across" label="Master" value={master.volume} axis="sideways" set={(v) => (master.volume = v)}>
        <i class="groove" data-track></i>
      </Control>
      <span class="number">{percent(master.volume)}</span>
      <hr />
      <button type="button" class="wheel" aria-label="ChatMix, set with the wheel on the headset" onclick={wheel}>
        <span>Game</span>
        <i class="mix" style:--value={mixer.balance}><i></i></i>
        <span>Chat</span>
      </button>
      <hr />
      <Pic name="headphones" /><Pic name="battery-high" /><span class="number">{mixer.battery}%</span>
    </div>
    {#each mixer.channels as channel (channel.id)}
      <div
        class={['pane', 'column', { target: target === channel.id && channel.id !== MIC && carrying !== channel.id, source: carrying === channel.id }]}
        data-channel={channel.id}
        data-tone={channel.tone}
        data-muted={channel.muted || undefined}
      >
        <div class="part-fader">
          <Control class="tall-fader" label={channel.name} value={channel.volume} set={(v) => (channel.volume = v)}>
            <b>{channel.name}</b>
            <span class="number">{channel.muted ? 'Off' : percent(channel.volume)}</span>
            <div class="rail" data-track><i class="fill"></i><i class="level" style:--level={channel.level}></i><i class="knob"></i></div>
          </Control>
          <button type="button" aria-label="Mute {channel.name}" aria-pressed={channel.muted} onclick={() => (channel.muted = !channel.muted)}>
            <Pic name={channel.id === MIC ? (channel.muted ? 'microphone-slash' : 'microphone') : channel.muted ? 'speaker-slash' : 'speaker-high'} />
          </button>
        </div>
        <Apps of={channel.id} {over} drop={(app, x) => mixer.move(app, under(x) ?? channel.id)} />
      </div>
    {/each}
  </div>
{:else}
  <Closed why="closed" />
{/if}
