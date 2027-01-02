<script lang="ts">
  import { graph, type Measured } from './gauges.ts'

  const { label, now, line }: { label: string; now: Measured; /** Whether the last minute is shown too */ line: boolean } = $props()
</script>

{#if line && now.past.length}
  <svg class="graph" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
    <path class="under" d={graph(now.past, now.max, true)} /><path class="over" d={graph(now.past, now.max)} />
  </svg>
{/if}
<div class={['stat', { alone: !line }]}><span class="one-line">{label}</span><strong>{now.value}<small>{now.unit}</small></strong></div>
