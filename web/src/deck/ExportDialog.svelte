<script lang="ts">
  import { onMount } from 'svelte'
  import type { Deck, Page } from './deck.svelte.ts'
  import Dialog from './Dialog.svelte'
  import { exportPages, save } from './transfer.ts'

  const { deck, pages, close }: { deck: Deck; pages: Page[]; close: () => void } = $props()

  // Made before the button is pressed: an iPad shares only right after a tap
  let file = $state.raw<File | null>(null)
  let problem = $state('')
  onMount(() => void exportPages(deck, pages).then((made) => (file = made), (e) => (problem = e.message)))
</script>

<Dialog title={pages.length === 1 ? `Export “${pages[0]!.name}”` : 'Export all pages'} {close}>
  <p>One file with {pages.length === 1 ? 'this page' : `all ${pages.length} pages`}, the pictures, and what every tile does.</p>
  <p>It also holds the texts that tiles type and the places of files on your PC. Look at that before you give it to somebody.</p>
  {#if problem}<p role="alert">{problem}</p>{/if}
  {#snippet buttons()}
    <button type="button" onclick={close}>Cancel</button>
    <button type="button" class="main" disabled={!file} onclick={() => save(file!).then(close)}>Save the file</button>
  {/snippet}
</Dialog>
