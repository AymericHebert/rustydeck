<script lang="ts">
  // A question or an explanation over the deck. Everything else waits.
  import type { Snippet } from 'svelte'
  import type { Attachment } from 'svelte/attachments'

  interface Props { title: string; close: () => void; children: Snippet; buttons: Snippet }
  const { title, close, children, buttons }: Props = $props()

  const show: Attachment<HTMLDialogElement> = (node) => node.showModal()
</script>

<dialog {@attach show} aria-label={title} onclose={close}>
  <h2>{title}</h2>
  {@render children()}
  <div class="buttons">{@render buttons()}</div>
</dialog>

<style>
  dialog { margin: auto; width: min(480px, 100% - 2 * var(--pad)); padding: 28px; border: 0; border-radius: var(--round-panel); background: var(--pane-strong); color: var(--ink); box-shadow: inset 0 0 0 1px var(--edge); -webkit-backdrop-filter: var(--frost); backdrop-filter: var(--frost); }
  dialog::backdrop { background: rgb(0 0 0 / 0.4); }
  h2 { margin-bottom: 12px; font-size: var(--text-title); font-weight: 600; }
  dialog :global(:is(p, ol)) { margin: 0 0 12px; line-height: 1.45; }
  dialog :global(ol) { padding-left: 22px; }
  dialog :global(li) { margin-bottom: 6px; }
  .buttons { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 20px; }
  .buttons :global(button) { min-height: 50px; padding: 0 24px; border-radius: 25px; background: var(--field); font-weight: 600; }
  .buttons :global(.main) { background: var(--ink); color: var(--ink-inverse); }
</style>
