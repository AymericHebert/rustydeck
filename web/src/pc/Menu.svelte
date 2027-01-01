<script lang="ts">
  // The menu of a right click.
  import type { Attachment } from 'svelte/attachments'
  import Icon from '../deck/Icon.svelte'
  import type { Desk, Entry } from './desk.svelte.ts'

  const { desk, x, y, entries }: { desk: Desk; x: number; y: number; entries: (Entry | null)[] } = $props()

  let width = $state(0)
  let height = $state(0)
  const close = () => (desk.menu = null)

  const keys: Attachment<HTMLElement> = (node) => {
    const before = document.activeElement as HTMLElement | null
    node.focus()
    return () => before?.focus()
  }
  function key(e: KeyboardEvent & { currentTarget: HTMLElement }) {
    const all = [...e.currentTarget.querySelectorAll<HTMLElement>('button:enabled')]
    const now = all.indexOf(document.activeElement as HTMLElement)
    if (e.key === 'Escape' || e.key === 'Tab') close()
    else if (e.key === 'ArrowDown') all[(now + 1) % all.length]?.focus()
    else if (e.key === 'ArrowUp') all.at(now < 1 ? -1 : now - 1)?.focus()
    else return
    e.preventDefault()
  }
</script>

<svelte:window onblur={close} onresize={close} />
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="behind" onpointerdown={close} oncontextmenu={(e) => e.preventDefault()}></div>
<div
  class="menu"
  role="menu"
  tabindex="-1"
  bind:offsetWidth={width}
  bind:offsetHeight={height}
  style:left="{Math.min(x, innerWidth - width - 8)}px"
  style:top="{Math.min(y, innerHeight - height - 8)}px"
  onkeydown={key}
  {@attach keys}
>
  {#each entries as entry, n (n)}
    {#if entry}
      <button
        type="button"
        role="menuitem"
        class={{ danger: entry.danger }}
        disabled={entry.off}
        onclick={() => {
          close()
          entry.run()
        }}
      ><Icon name={entry.icon} /><span>{entry.name}</span>{#if entry.keys}<kbd>{entry.keys}</kbd>{/if}</button>
    {:else}<hr />{/if}
  {/each}
</div>

<style>
  .behind { position: fixed; inset: 0; z-index: 20; }
  .menu { position: fixed; z-index: 21; min-width: 220px; max-width: 320px; padding: 4px; border: 1px solid var(--line); border-radius: 8px; background: var(--raised); box-shadow: 0 8px 28px rgb(0 0 0 / 0.28); outline: none; }
  button { display: flex; align-items: center; gap: 10px; width: 100%; height: 30px; padding: 0 10px; border-radius: 4px; text-align: left; }
  button:enabled:is(:hover, :focus-visible) { background: var(--hover); outline: none; }
  span { flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  button :global(.icon) { flex: none; font-size: 17px; }
  kbd { color: var(--soft); font: inherit; font-size: var(--text-small); }
  hr { height: 1px; margin: 4px 0; border: 0; background: var(--line); }
  .danger { color: var(--danger); }
</style>
