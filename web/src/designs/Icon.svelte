<script lang="ts">
  import { getContext } from 'svelte'
  import { svg, type Weight } from './icons.ts'

  const { name }: { name: string } = $props()
  const weight = getContext<Weight>('icons')
</script>

<!-- Drawings come from the icon package only. Anything else, such as an emoji, is plain text -->
<span class="icon" aria-hidden="true">{#if svg(name, weight)}{@html svg(name, weight)}{:else}{name}{/if}</span>
