<script lang="ts">
  // The programs in the PC's Start menu, with their own icons.
  import { onMount } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import { SvelteMap } from 'svelte/reactivity'
  import Icon from '../deck/Icon.svelte'
  import type { Program, Tools } from '../deck/tools.svelte.ts'

  interface Props {
    tools: Tools
    /** The ID of the chosen one */
    chosen?: string
    choose: (program: Program) => void
  }
  const { tools, chosen, choose }: Props = $props()

  let all = $state.raw<Program[] | null>(null)
  let problem = $state('')
  let search = $state('')
  const pictures = new SvelteMap<string, string>()

  const found = $derived.by(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    return (all ?? []).filter((p) => words.every((w) => p.name.toLowerCase().includes(w) || p.file?.toLowerCase().includes(w)))
  })

  async function look() {
    problem = ''
    all = null
    try {
      all = await tools.programs()
    } catch (e) {
      problem = (e as Error).message
    }
  }
  onMount(() => {
    void look()
    return () => pictures.forEach((url) => URL.revokeObjectURL(url))
  })

  /** Asks for an icon only once its row is in view: a PC has hundreds. */
  const load = (id: string): Attachment => (node) => {
    const watch = new IntersectionObserver(([row]) => {
      if (!row?.isIntersecting) return
      watch.disconnect()
      if (!pictures.has(id)) tools.programPicture(id).then((blob) => pictures.set(id, URL.createObjectURL(blob)), () => {})
    })
    watch.observe(node)
    return () => watch.disconnect()
  }
</script>

<div class="programs">
  <input class="field" type="search" placeholder="Search" aria-label="Search programs" autocomplete="off" bind:value={search} />
  {#if problem}
    <p class="problem" role="alert">{problem} <button type="button" class="again" onclick={look}>Try again</button></p>
  {:else if !all}
    <p class="soft" role="status">Asking the PC…</p>
  {:else if !found.length}
    <p class="soft">Nothing found. A program that isn't in the Start menu can be opened with “Open a file or folder”.</p>
  {/if}
  <div class="list">
    {#each found as program (program.id)}
      <button type="button" aria-pressed={program.id === chosen} onclick={() => choose(program)} {@attach load(program.id)}>
        {#if pictures.get(program.id)}<img src={pictures.get(program.id)} alt="" />{:else}<Icon name="app-window" />{/if}
        <span>{program.name}</span>
      </button>
    {/each}
  </div>
</div>

<style>
  .programs { display: grid; gap: 12px; }
  .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 2px; }
  .list button { display: flex; align-items: center; gap: 10px; min-height: 40px; padding: 6px 10px; border-radius: var(--round-small); text-align: left; }
  .list button:hover { background: var(--hover); }
  .list button[aria-pressed='true'] { box-shadow: inset 0 0 0 2px var(--ink); }
  .list span { min-width: 0; overflow-wrap: anywhere; line-height: 1.2; }
  .list img, .list :global(.icon) { flex: none; width: 26px; height: 26px; font-size: 24px; }
  .again { text-decoration: underline; min-height: var(--finger); }
  .problem { color: var(--danger); }
</style>
