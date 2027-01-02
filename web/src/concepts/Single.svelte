<script lang="ts">
  // One channel of the mixer, for any page. Drag for the volume, tap to mute.
  import Control from '../deck/Control.svelte'
  import { percent } from '../deck/format.ts'
  import { mixer } from './mixer.svelte.ts'

  const { of }: { of: string } = $props()
  const channel = $derived(mixer.of(of))
</script>

<div class="single" data-tone={channel.tone} data-muted={channel.muted || undefined}>
  <Control class="fader" label={channel.name} value={channel.volume} set={(v) => (channel.volume = v)} tap={() => (channel.muted = !channel.muted)}>
    <strong>{channel.muted ? 'Off' : percent(channel.volume)}</strong>
    <div class="rail" data-track><i class="fill"></i><i class="level" style:--level={channel.level}></i><i class="knob"></i></div>
    <span class="one-line">{channel.name}</span>
  </Control>
</div>
