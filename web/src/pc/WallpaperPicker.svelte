<script lang="ts">
  // Ready-made wallpapers, and the owner's own picture. 
  import type { Wallpaper as Choice } from '../deck/deck.svelte.ts'
  import { forWallpaper, shrink } from './pictures.ts'
  import type { Tools } from '../deck/tools.svelte.ts'
  import Wallpaper from '../deck/Wallpaper.svelte'
  import { ready } from '../deck/wallpapers.ts'

  interface Props {
    /** Nothing if none is chosen, because a page looks like the rest of the deck */
    value: Choice | undefined
    choose: (wallpaper: Choice) => void
    /** Without these, there are only the ready-made ones */
    tools?: Tools
    /** All beside each other, where there is room */
    row?: boolean
  }
  const { value, choose, tools, row = false }: Props = $props()

  let busy = $state(false)
  let problem = $state('')
  const own = $derived(value && 'picture' in value ? value : undefined)

  async function take(input: HTMLInputElement) {
    const file = input.files?.[0]
    input.value = ''
    if (!file || !tools) return
    busy = true
    problem = ''
    try {
      choose({ picture: await tools.addPicture(await shrink(file, forWallpaper)) })
    } catch (e) {
      problem = (e as Error).message
    }
    busy = false
  }
</script>

<div class={['choices', { row }]}>
  {#each Object.entries(ready) as [id, { name }] (id)}
    <button type="button" class="choice" aria-label={name} aria-pressed={value !== undefined && 'ready' in value && value.ready === id} onclick={() => choose({ ready: id })}>
      <Wallpaper wallpaper={{ ready: id }} />
    </button>
  {/each}
  {#if own}
    <button type="button" class="choice" aria-label="Own picture" aria-pressed="true"><Wallpaper wallpaper={own} url={(id) => tools?.url(id)} /></button>
  {/if}
</div>
{#if tools}
  <label class="push pick">
    {busy ? 'One moment…' : 'Own picture…'}
    <input type="file" accept="image/*" aria-label="Choose your own picture" disabled={busy} onchange={(e) => take(e.currentTarget)} />
  </label>
{/if}
{#if problem}<p class="problem" role="alert">{problem}</p>{/if}

<style>
  .choices { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 10px; }
  .row { grid-template-columns: repeat(auto-fit, minmax(44px, 1fr)); }
  .choice { position: relative; min-height: 0; width: 100%; aspect-ratio: 4 / 3; padding: 0; border: 0; border-radius: var(--round-small); overflow: hidden; }
  .choice:hover { filter: brightness(1.08); }
  .choice[aria-pressed='true'] { box-shadow: 0 0 0 2px var(--raised), 0 0 0 4px var(--ink); }
  .pick { margin-top: 10px; }
  .problem { margin-top: 8px; color: var(--danger); }
</style>
