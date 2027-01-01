<script lang="ts">
  // A question, an explanation or a choice over the deck. Everything else waits. Long contents scroll between the title and the buttons.
  import type { Snippet } from 'svelte'
  import type { Attachment } from 'svelte/attachments'

  interface Props {
    title: string
    close: () => void
    children: Snippet
    buttons: Snippet
    /** For choosing from many things. Keeps its height while searching. */
    large?: boolean
  }
  const { title, close, children, buttons, large = false }: Props = $props()

  const show: Attachment<HTMLDialogElement> = (node) => node.showModal()
</script>

<!-- The keyboard of the iPad moves the page, and doesn't always move it back -->
<dialog {@attach show} class={{ large }} aria-label={title} onclose={(e) => e.target === e.currentTarget && close()} onfocusout={() => scrollTo(0, 0)}>
  <h2>{title}</h2>
  <div class="body">{@render children()}</div>
  <div class="buttons">{@render buttons()}</div>
</dialog>

<style>
  dialog { margin: auto; flex-direction: column; width: min(480px, 100% - 2 * var(--pad)); max-height: calc(100% - 2 * var(--pad)); padding: 28px 0; border: 0; border-radius: var(--round-panel); background: var(--pane-strong); color: var(--ink); box-shadow: inset 0 0 0 1px var(--edge); -webkit-backdrop-filter: var(--frost); backdrop-filter: var(--frost); overflow: hidden; }
  dialog[open] { display: flex; }
  dialog.large { width: min(720px, 100% - 2 * var(--pad)); height: min(780px, 100% - 2 * var(--pad)); }
  dialog::backdrop { background: rgb(0 0 0 / 0.4); }
  h2 { margin-bottom: 12px; padding: 0 28px; font-size: var(--text-title); font-weight: 600; }
  .body { flex: 1 1 auto; min-height: 0; padding: 4px 28px; overflow-y: auto; overscroll-behavior: contain; }
  .body > :global(:is(p, ol)) { margin: 0 0 12px; line-height: 1.45; }
  .body > :global(ol) { padding-left: 22px; }
  .body > :global(ol > li) { margin-bottom: 6px; }
  .buttons { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 10px; margin-top: 20px; padding: 0 28px; }
  .buttons :global(button) { min-height: 50px; padding: 0 24px; border-radius: 25px; background: var(--field); font-weight: 600; }
  .buttons :global(.main) { background: var(--ink); color: var(--ink-inverse); }
  .buttons :global(.first) { margin-right: auto; }
</style>
