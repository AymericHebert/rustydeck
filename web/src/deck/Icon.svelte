<script lang="ts">
  import { svg } from './icons.ts'

  const { name }: { name: string } = $props()
</script>

<!-- Drawings come from the icon package only. Anything else, such as an emoji, is plain text -->
<span class="icon" aria-hidden="true">{#if svg(name)}{@html svg(name)}{:else}{name}{/if}</span>
