<script lang="ts">
  import type { Deck } from './deck.svelte.ts'
  import Dialog from './Dialog.svelte'
  import Icon from './Icon.svelte'
  import { build, templates } from './templates.ts'

  const { deck, close }: { deck: Deck; close: () => void } = $props()

  function add(template: (typeof templates)[number]) {
    const { page, actions } = build(template)
    deck.addPages([page], actions)
    // The next thing is giving it a name
    deck.panel = 'page'
    close()
  }
</script>

<Dialog title="Add a page" {close}>
  <div class="list">
    {#each templates as template (template.name)}
      <button type="button" onclick={() => add(template)}>
        <Icon name={template.icon} /><span><b>{template.name}</b><span class="soft">{template.about}</span></span>
      </button>
    {/each}
  </div>
  {#snippet buttons()}<button type="button" onclick={close}>Cancel</button>{/snippet}
</Dialog>

<style>
  .list { display: grid; gap: 8px; }
  button { display: flex; align-items: center; gap: 16px; min-height: 62px; padding: 8px 18px; border-radius: var(--round-small); background: var(--field); text-align: left; }
  button :global(.icon) { font-size: 30px; }
  button > span { display: grid; }
</style>
