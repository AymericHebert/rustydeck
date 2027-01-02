<script lang="ts">
  import Dialog from '../deck/Dialog.svelte'
  import { allGauges, gauges } from '../deck/gauges.ts'
  import Icon from '../deck/Icon.svelte'
  import type { Desk } from './desk.svelte.ts'
  import { build, look, type Template, templates } from './templates.ts'

  const { desk, close }: { desk: Desk; close: () => void } = $props()
  const deck = $derived(desk.deck)
  let busy = $state(false)

  // What this PC tells about itself takes a moment to find out, above all the temperature
  $effect(() => desk.measure(allGauges))
  const LONGEST = 8000
  async function silent(template: Template) {
    const wanted = allGauges.filter((g) => Object.values(template.tiles).some((t) => t.gauges?.includes(g)))
    const until = performance.now() + LONGEST
    while (wanted.some((g) => desk.tells(g) === undefined) && performance.now() < until) await new Promise((done) => setTimeout(done, 100))
    return wanted.filter((g) => !desk.tells(g))
  }

  async function add(template: Template) {
    busy = true
    const [{ found, missing }, without] = await Promise.all([look(template, deck.pc.tools!), silent(template)])
    const { page, actions } = build(template, found, without)
    missing.push(...without.map((g) => gauges[g].name))
    desk.view = 'deck'
    deck.addPages([page], actions)
    close()
    if (missing.length) deck.say(`Not found on this PC, so left out: ${missing.join(', ')}.`)
    if (template.once && !missing.includes('Discord')) desk.asking = { what: 'once', about: template.once }
  }
</script>

<Dialog title="Add a page" {close} wide>
  <div class="list">
    {#each templates as template (template.name)}
      <button type="button" class={{ whole: template.whole }} disabled={busy} onclick={() => add(template)}>
        <Icon name={template.icon} /><span><b>{template.name}</b><span class="soft">{template.about}</span></span>
      </button>
    {/each}
  </div>
  {#if busy}<p role="status">Looking at what your PC has…</p>{/if}
  {#snippet buttons()}<button type="button" onclick={close}>Cancel</button>{/snippet}
</Dialog>

<style>
  .list { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  button { display: flex; align-items: center; gap: 14px; min-height: 60px; padding: 10px 14px; border: 1px solid var(--line); border-radius: 8px; background: var(--control); text-align: left; }
  button:hover:enabled { background: var(--hover); }
  .whole { min-height: 92px; }
  button :global(.icon) { flex: none; font-size: 26px; }
  .whole :global(.icon) { font-size: 36px; }
  button > span { display: grid; gap: 2px; }
  p { margin-top: 12px; }
</style>
