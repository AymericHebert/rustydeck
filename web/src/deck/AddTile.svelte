<script lang="ts">
  // What kind of tile to add. Chooses what it does at once, so that a new tile is useful from the start.
  import { type Content, type Deed, deeds, suggest } from './actions.ts'
  import DeedDialog from './DeedDialog.svelte'
  import type { Deck, Kind, Tile } from './deck.svelte.ts'
  import Dialog from './Dialog.svelte'
  import Icon from './Icon.svelte'
  import { forTile, shrink } from './pictures.ts'
  import type { Program } from './tools.svelte.ts'

  const { deck, close }: { deck: Deck; close: () => void } = $props()

  const tools = $derived(deck.pc.tools)
  const offered: Deed[] = ['program', 'website', 'file', 'keys', 'text', 'system', 'macro']
  let deed = $state<Deed | null>(null)
  let full = $state(false)

  const mute: Content = { do: 'system', what: 'mute' }
  const others: { about: string; does?: Content; tile: Partial<Tile> & { kind: Kind } }[] = [
    { about: 'Folder', tile: { kind: 'folder', label: 'Folder', icon: 'folder', inside: [] } },
    { about: 'Volume slider', does: mute, tile: { kind: 'slider', label: 'Volume', icon: 'speaker-high', tone: 'teal' } },
    { about: 'Mute switch', does: mute, tile: { kind: 'toggle', label: 'Sound', icon: 'speaker-high', tone: 'teal' } },
    { about: 'Clock', tile: { kind: 'clock', label: 'Clock', icon: 'clock' } },
    { about: 'Empty tile', tile: { kind: 'button' } },
  ]

  function add(tile: Partial<Tile> & { kind: Kind }, content?: Content, name = '') {
    if (deck.add(tile, content && { content, name })) close()
    else {
      deed = null
      full = true
    }
  }

  async function addDeed(content: Content, program?: Program) {
    const { name, label, icon } = suggest(content, program?.name)
    let picture: string | undefined
    if (program && tools) {
      // Without its own icon, the tile still works
      picture = await tools.programPicture(program.id).then((blob) => shrink(blob, forTile)).then((blob) => tools.addPicture(blob)).catch(() => undefined)
    }
    add({ kind: 'button', label, icon, ...(picture && { picture }) }, content, name)
  }
</script>

{#if deed && tools}
  <DeedDialog title={deeds[deed].name} {tools} only={deed} done={addDeed} close={() => (deed = null)} />
{:else}
  <Dialog title={deck.folder ? `Add to “${deck.folder.label}”` : 'Add a tile'} {close}>
    {#if full}<p class="problem" role="alert">There is no room left here. Make a tile smaller, or choose smaller tiles under Page.</p>{/if}
    {#if tools}
      <div class="kinds">
        {#each offered as kind (kind)}
          <button type="button" disabled={!deck.hasRoom('button')} onclick={() => (deed = kind)}><Icon name={deeds[kind].icon} />{deeds[kind].name}</button>
        {/each}
      </div>
    {/if}
    <div class="kinds">
      {#each others.filter((o) => !deck.folder || o.tile.kind === 'button') as { about, tile, does } (about)}
        <button type="button" disabled={!deck.hasRoom(tile.kind)} onclick={() => add(tile, does, does && suggest(does).name)}><Icon name={tile.icon ?? 'star'} />{about}</button>
      {/each}
    </div>
    {#if !deck.hasRoom('button')}<p class="soft">{deck.folder ? 'A folder holds nine tiles.' : 'This page is full. Smaller tiles make room: see under Page.'}</p>{/if}
    {#snippet buttons()}<button type="button" onclick={close}>Cancel</button>{/snippet}
  </Dialog>
{/if}

<style>
  .kinds { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .kinds + .kinds { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--track); }
  .kinds button { display: flex; align-items: center; gap: 12px; min-height: 56px; padding: 6px 14px; border-radius: var(--round-small); background: var(--field); line-height: 1.2; text-align: left; }
  .kinds :global(.icon) { flex: none; font-size: 26px; }
  .problem { color: var(--danger); }
  .soft { margin-top: 12px; }
</style>
