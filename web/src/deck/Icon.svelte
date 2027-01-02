<script lang="ts">
  import { svg } from './icons.ts'
  import { fromLibrary, isIconName } from './library.svelte.ts'

  const { name }: { name: string } = $props()
  const drawing = $derived(svg(name) ?? fromLibrary(name))
</script>

<!-- Drawings come from the icon package only. Anything else, such as an emoji, is plain text -->
<span class="icon" aria-hidden="true">{#if drawing}{@html drawing}{:else if !isIconName(name)}{name}{/if}</span>
