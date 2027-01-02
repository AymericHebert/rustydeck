<script lang="ts">
  // The bar below the pages.
  import type { Snippet } from 'svelte'
  import type { Deck } from './deck.svelte.ts'
  import Icon from './Icon.svelte'

  const { deck, children }: { deck: Deck; children?: Snippet } = $props()
</script>

<nav class="dock" aria-label="Pages on the iPad">
  <div class="tabs">
    {#each deck.names as { id, name, icon }, n (id)}
      <button type="button" aria-current={deck.page === n ? 'page' : undefined} onclick={() => deck.go(n)}><Icon name={icon} /><span>{name}</span></button>
    {/each}
  </div>
  {@render children?.()}
</nav>
