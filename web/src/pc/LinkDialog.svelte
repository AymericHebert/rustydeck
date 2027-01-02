<script lang="ts">
  // Which programs bring up the page in view. Games rarely stand in the Start menu with their file, so this shows what is open now.
  import { onMount } from 'svelte'
  import { mostPrograms } from '../deck/deck.svelte.ts'
  import Dialog from '../deck/Dialog.svelte'
  import type { Desk } from './desk.svelte.ts'

  const { desk, close }: { desk: Desk; close: () => void } = $props()
  const deck = $derived(desk.deck)

  let open = $state.raw<{ file: string; title: string }[] | null>(null)
  let problem = $state('')
  let typed = $state('')

  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase()
  const linked = $derived(deck.current?.programs ?? [])
  const offered = $derived(open?.filter((p) => !linked.some((file) => same(file, p.file))))
  const elsewhere = (file: string) => deck.pages.find((p) => p !== deck.current && p.programs?.some((other) => same(other, file)))?.name
  const good = $derived(/^[^\\/:*?"<>|]{1,96}\.exe$/i.test(typed.trim()))
  const full = $derived(linked.length >= mostPrograms)

  onMount(() => {
    const look = () => deck.pc.tools!.openPrograms().then((found) => ([open, problem] = [found, '']), (e: Error) => (problem = e.message))
    void look()
    // A game that is started now appears by itself
    const timer = setInterval(look, 2000)
    return () => clearInterval(timer)
  })

  function link(file: string) {
    deck.linkProgram(file)
    close()
  }
</script>

<Dialog title="Which program brings up “{deck.current?.name}”?" {close} wide>
  {#if full}<p>A page can have {mostPrograms} programs.</p>{/if}
  <h3>Open on this PC now</h3>
  <p class="soft">Your game or program isn't here? Start it, and then come back to this window.</p>
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
  {#if !offered}<p class="soft" role="status">Asking the PC…</p>{/if}
  <div class="list">
    {#each offered ?? [] as { file, title } (file)}
      <button type="button" disabled={full} onclick={() => link(file)}>
        <b>{title || file}</b>
        <span class="soft">{file}{#if elsewhere(file)}, now brings up “{elsewhere(file)}”{/if}</span>
      </button>
    {/each}
  </div>
  <form onsubmit={(e) => { e.preventDefault(); if (good && !full) link(typed.trim()) }}>
    <label>Or type the name of its file<input class="field" placeholder="game.exe" autocomplete="off" spellcheck="false" bind:value={typed} /></label>
    <button type="submit" disabled={!good || full}>Add</button>
  </form>
  {#snippet buttons()}<button type="button" onclick={close}>Cancel</button>{/snippet}
</Dialog>

<style>
  h3 { font-size: var(--text-label); font-weight: 600; }
  .list { display: grid; gap: 6px; margin: 12px 0 18px; }
  .list button, form button { border: 1px solid var(--line); border-radius: 8px; background: var(--control); }
  .list button { display: grid; gap: 2px; padding: 10px 14px; text-align: left; }
  .list button > * { min-width: 0; overflow-wrap: anywhere; }
  button:hover:enabled { background: var(--hover); }
  form { display: flex; align-items: end; gap: 8px; }
  label { flex: 1; display: grid; gap: 6px; }
  form button { min-height: 36px; padding: 0 18px; }
  .problem { color: var(--danger); }
</style>
