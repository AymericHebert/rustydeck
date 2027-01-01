<script lang="ts">
  // Ready-made wallpapers, and the owner's own picture. Used on the iPad and on the PC page.
  import type { Wallpaper as Choice } from './deck.svelte.ts'
  import { forWallpaper, shrink } from './pictures.ts'
  import type { Tools } from './tools.svelte.ts'
  import Wallpaper from './Wallpaper.svelte'
  import { ready } from './wallpapers.ts'

  interface Props {
    /** Nothing if none is chosen, because a page looks like the rest of the deck */
    value: Choice | undefined
    choose: (wallpaper: Choice) => void
    /** Without these, there are only the ready-made ones */
    tools?: Tools
  }
  const { value, choose, tools }: Props = $props()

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

<div class="choices">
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
  <label class="own">
    {busy ? 'One moment…' : 'Choose your own picture'}
    <input type="file" accept="image/*" aria-label="Choose your own picture" disabled={busy} onchange={(e) => take(e.currentTarget)} />
  </label>
{/if}
{#if problem}<p class="problem" role="alert">{problem}</p>{/if}

<style>
  .choices { display: grid; grid-template-columns: repeat(auto-fill, minmax(84px, 1fr)); gap: 12px; }
  .choice { position: relative; min-height: 0; width: 100%; aspect-ratio: 4 / 3; padding: 0; border: 0; border-radius: var(--round-small); overflow: hidden; cursor: pointer; }
  .choice[aria-pressed='true'] { outline: 3px solid var(--ink); outline-offset: 2px; }
  .own { position: relative; display: grid; place-items: center; min-height: 48px; margin-top: 12px; padding: 0 18px; border-radius: 24px; background: var(--field); font-weight: 600; cursor: pointer; }
  .own:focus-within { outline: 3px solid var(--coral); outline-offset: 3px; }
  input { position: absolute; inset: 0; opacity: 0; width: 100%; height: 100%; cursor: pointer; }
  .problem { margin-top: 8px; color: var(--danger); }
</style>
