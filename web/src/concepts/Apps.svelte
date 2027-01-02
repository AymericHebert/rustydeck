<script lang="ts">
  // The apps of one category. Each can be dragged to another.
  import { touch } from '../deck/touch.ts'
  import { mixer } from './mixer.svelte.ts'
  import Pic from './Pic.svelte'

  const { of, over, drop }: { of: string; over: (x: number | null, app?: string) => void; drop: (app: string, x: number) => void } = $props()
  let held = $state<{ id: string; x: number; y: number; at: number } | null>(null)

  function slide(id: string, node: HTMLElement, dx: number, dy: number, e: PointerEvent) {
    // The concepts are drawn smaller on a small screen
    const shrunk = node.getBoundingClientRect().width / node.offsetWidth || 1
    held = { id, x: (held?.x ?? 0) + dx / shrunk, y: (held?.y ?? 0) + dy / shrunk, at: e.clientX }
    over(e.clientX, id)
  }
  function end() {
    if (held) drop(held.id, held.at)
    held = null
    over(null)
  }
</script>

<div class="apps" data-keeps-finger>
  {#each mixer.inside(of) as app (app.id)}
    <div
      class={['app-chip', { carried: held?.id === app.id }]}
      role="group"
      aria-label={app.name}
      style:translate={held?.id === app.id ? `${held.x}px ${held.y}px` : undefined}
      {@attach touch(() => ({ slide: (dx, dy, e) => slide(app.id, e.currentTarget as HTMLElement, dx, dy, e), end, allWays: true }))}
    >
      <span class="app-icon" data-tone={app.tone}><Pic name={app.icon} /></span><span class="one-line">{app.name}</span>{#if app.active}<i class="plays" title="Plays now"></i>{/if}
    </div>
  {:else}
    <p class="empty">{of === 'mic' ? '' : 'No apps'}</p>
  {/each}
</div>
