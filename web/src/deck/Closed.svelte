<script lang="ts">
  // What is there instead of the mixer, and what helps.
  import Icon from './Icon.svelte'
  import { closed, type Mix } from './mixer.svelte.ts'

  const { mix, state }: { mix: Mix; state: keyof typeof closed } = $props()
  const waits = $derived(state === 'closed' || state === 'starting')
  const text = $derived(waits && !mix.startable ? 'Open it on the PC. From then on, you can also start it here.' : closed[state].text)
</script>

<div class="closed" role="status">
  <Icon name={waits ? 'sliders-horizontal' : 'warning'} />
  <strong>{closed[state].title}</strong>
  <p>{text}</p>
  {#if waits && mix.startable}
    <button type="button" disabled={state === 'starting'} onclick={() => mix.start()}>{state === 'starting' ? 'Starting…' : 'Start rustymix'}</button>
  {/if}
</div>
