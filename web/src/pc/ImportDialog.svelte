<script lang="ts">
  // Shows what imported pages would do, before they can do it.
  import { onMount } from 'svelte'
  import type { Action } from '../deck/actions.ts'
  import type { Page } from '../deck/deck.svelte.ts'
  import Dialog from '../deck/Dialog.svelte'
  import type { Desk } from './desk.svelte.ts'
  import { harmless, inspect, withQuestions } from './transfer.ts'

  const { desk, file, close }: { desk: Desk; file: File; close: () => void } = $props()
  const deck = $derived(desk.deck)

  let found = $state.raw<{ pages: Page[]; actions: Record<string, Action> } | null>(null)
  let problem = $state('')
  onMount(() => void deck.pc.tools!.import(file).then((read) => (found = read), (e) => (problem = e.message)))

  function add(deeds: boolean) {
    const { pages, actions } = found!
    const added = deeds ? deck.addPages(pages, withQuestions(actions)) : deck.addPages(harmless(pages))
    if (added) {
      desk.view = 'deck'
      close()
    } else problem = 'There is no room for these pages. A deck holds 20.'
  }
  const count = $derived(found?.pages.length === 1 ? 'page' : `${found?.pages.length} pages`)
</script>

<Dialog title={found ? `Add ${count === 'page' ? 'this page' : `these ${count}`}?` : 'Import'} {close} large={found !== null}>
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
  {#if found}
    <p>Tiles can open programs and press keys on your PC. Add these only if you know what every line does, or trust where the file comes from.</p>
    {#each found.pages as page (page.id)}
      <h3>{page.name}</h3>
      {#if page.programs}<p>Comes up by itself with {page.programs.join(', ')}</p>{/if}
      <ul>
        {#each inspect(page, found.actions) as tile (tile.id)}
          <li>
            <b>{tile.label}</b>
            {#each tile.does as { gesture, lines } (gesture)}
              <div class="does"><span class="soft">{gesture}</span><div>{#each lines as line, n (n)}<p>{line}</p>{/each}</div></div>
            {/each}
          </li>
        {:else}<li class="soft">Its tiles do nothing.</li>{/each}
      </ul>
    {/each}
  {:else if !problem}
    <p role="status">Reading the file…</p>
  {/if}
  {#snippet buttons()}
    <button type="button" class="first" onclick={close}>{problem ? 'Close' : 'Cancel'}</button>
    {#if found}
      <button type="button" onclick={() => add(false)}>Only how they look</button>
      <button type="button" class="main" onclick={() => add(true)}>Add with what they do</button>
    {/if}
  {/snippet}
</Dialog>

<style>
  h3 { margin: 18px 0 4px; font-size: var(--text-label); font-weight: 600; }
  ul { padding: 0; list-style: none; }
  li { padding: 10px 0; border-top: 1px solid var(--track); -webkit-user-select: text; user-select: text; }
  .does { display: grid; grid-template-columns: 100px 1fr; gap: 10px; }
  .does p { overflow-wrap: anywhere; }
  .problem { color: var(--danger); }
</style>
