<script lang="ts">
  // What is there instead of the mixer, and what helps.
  import { mixer } from './mixer.svelte.ts'
  import Pic from './Pic.svelte'

  const { why, big = true }: { why: 'closed' | 'old' | 'off'; big?: boolean } = $props()
  const words = {
    closed: ['rustymix is closed', 'The mixer comes back by itself when it opens.'],
    old: ['Your rustymix is too old', 'This needs rustymix 0.7.0 or newer. You have 0.6.0. Download the new one on the PC.'],
    off: ['rustymix keeps others out', 'On the PC, open rustymix, then Settings, and turn on “Let rustydeck control rustymix”.'],
  }
  const [title, text] = $derived(words[why])
</script>

<div class={['closed', { pane: big }]}>
  <Pic name={why === 'closed' ? 'sliders-horizontal' : 'warning'} />
  <strong>{title}</strong>
  <p>{text}</p>
  {#if why === 'closed'}
    <button type="button" disabled={mixer.starting} onclick={() => mixer.open()}>{mixer.starting ? 'Starting…' : 'Start rustymix'}</button>
  {/if}
</div>
