<script lang="ts">
  // The dialogs of the window. One at a time.
  import { type Content, deeds, suggest } from '../deck/actions.ts'
  import type { Gesture } from '../deck/deck.svelte.ts'
  import Dialog from '../deck/Dialog.svelte'
  import type { Program } from '../deck/tools.svelte.ts'
  import AddPage from './AddPage.svelte'
  import DeedDialog from './DeedDialog.svelte'
  import type { Desk } from './desk.svelte.ts'
  import ExportDialog from './ExportDialog.svelte'
  import IconDialog from './IconDialog.svelte'
  import ImportDialog from './ImportDialog.svelte'
  import LinkDialog from './LinkDialog.svelte'
  import { forTile, shrink } from './pictures.ts'
  import { gestures } from './transfer.ts'

  const { desk }: { desk: Desk } = $props()
  const deck = $derived(desk.deck)
  const tools = $derived(deck.pc.tools!)
  const asking = $derived(desk.asking)
  const close = () => (desk.asking = null)

  /** A new tile does something from the start. */
  async function add(content: Content, program?: Program) {
    const { name, label, icon } = suggest(content, program?.name)
    let picture: string | undefined
    if (program) {
      // Without its own icon, the tile still works
      picture = await tools.programPicture(program.id).then((blob) => shrink(blob, forTile)).then((blob) => tools.addPicture(blob)).catch(() => undefined)
    }
    close()
    desk.room(deck.add({ kind: 'button', label, icon, ...(picture && { picture }) }, { content, name }))
  }

  function setDeed(gesture: Gesture, content: Content | null, program?: Program) {
    const tile = deck.tile
    close()
    if (!tile) return
    const same = JSON.stringify(content) === JSON.stringify(deck.content(tile.does[gesture]) ?? null)
    if (!same) deck.setDeed(tile, gesture, content, content ? suggest(content, program?.name).name : '')
  }

  function change(what: () => void) {
    deck.remember()
    what()
  }
</script>

{#if asking?.what === 'new'}
  <DeedDialog title={deeds[asking.deed].name} {tools} only={asking.deed} done={add} {close} />
{:else if asking?.what === 'deed' && deck.tile}
  {const { gesture } = $derived(asking)}
  {const id = $derived(deck.tile.does[gesture])}
  <DeedDialog
    title="{gestures[gesture]}: what should it do?"
    {tools}
    value={deck.content(id)}
    done={(content, program) => setDeed(gesture, content, program)}
    remove={id ? () => setDeed(gesture, null) : undefined}
    {close}
  />
{:else if asking?.what === 'icon' && deck.tile}
  {const tile = $derived(deck.tile)}
  <IconDialog
    icon={tile.picture ? '' : tile.icon}
    {tools}
    choose={(icon) => change(() => {
      tile.icon = icon
      delete tile.picture
      if (tile.background === 'picture') tile.background = 'glass'
    })}
    choosePicture={(id) => change(() => (tile.picture = id))}
    {close}
  />
{:else if asking?.what === 'page-icon' && deck.current}
  {const page = $derived(deck.current)}
  <IconDialog icon={page.icon} pictures={false} choose={(icon) => change(() => (page.icon = icon))} {close} />
{:else if asking?.what === 'add-page'}
  <AddPage {desk} {close} />
{:else if asking?.what === 'link' && deck.current}
  <LinkDialog {desk} {close} />
{:else if asking?.what === 'export'}
  <ExportDialog {deck} pages={asking.pages} {close} />
{:else if asking?.what === 'import'}
  <ImportDialog {desk} file={asking.file} {close} />
{:else if asking?.what === 'once'}
  <Dialog title="To do once" {close}>
    <ol>{#each asking.about as step (step)}<li>{step}</li>{/each}</ol>
    {#snippet buttons()}<button type="button" class="main" onclick={close}>Got it</button>{/snippet}
  </Dialog>
{/if}
