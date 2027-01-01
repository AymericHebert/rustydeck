<script lang="ts">
  // What can be changed about the chosen tile.
  import { type Content, suggest } from './actions.ts'
  import { type Background, type Deck, type Gesture, least, tones } from './deck.svelte.ts'
  import DeedDialog from './DeedDialog.svelte'
  import Icon from './Icon.svelte'
  import IconDialog from './IconDialog.svelte'
  import type { Program } from './tools.svelte.ts'
  import Typed from './Typed.svelte'

  const { deck }: { deck: Deck } = $props()

  const sizes = [[1, 1], [2, 1], [1, 2], [2, 2], [3, 2]] as const
  const names: Record<Gesture, string> = { tap: 'Tap', hold: 'Hold', up: 'Swipe up', down: 'Swipe down' }
  const backgrounds: [Background, string][] = [['glass', 'Glass'], ['colour', 'Colour'], ['picture', 'Picture']]
  const tile = $derived(deck.tile)
  const spot = $derived(deck.current && tile && !deck.folder ? deck.layout(deck.current)[tile.id] : undefined)
  const tools = $derived(deck.pc.tools)
  let full = $state(false)
  let changing = $state<Gesture | 'icon' | null>(null)

  /** Tapping a folder opens it, and dragging moves a slider. */
  const gestures = $derived.by((): Gesture[] => {
    if (tile?.kind === 'clock') return []
    if (tile?.kind === 'slider') return ['tap', 'hold']
    return tile?.kind === 'folder' || tile?.kind === 'toggle' ? ['hold', 'up', 'down'] : ['tap', 'hold', 'up', 'down']
  })

  function change(what: () => void) {
    deck.remember()
    what()
  }
  const room = (fits: boolean) => (full = !fits)

  function setDeed(gesture: Gesture, content: Content | null, program?: Program) {
    if (!tile) return
    const same = JSON.stringify(content) === JSON.stringify(deck.content(tile.does[gesture]) ?? null)
    const name = content?.do === 'macro' ? tile.label || 'Macro' : content ? suggest(content, program?.name).name : ''
    if (!same) deck.setDeed(tile, gesture, content, name)
    changing = null
  }
</script>

{#if tile}
  {const small = $derived(least(tile.kind))}
  <div class="editor" data-keeps-finger>
    <Typed label="Name" value={tile.label} {deck} change={(text) => (tile.label = text)} />
    {#if tile.kind === 'button' || tile.kind === 'folder' || tile.kind === 'toggle'}
      <div class="part">
        <h3>Icon</h3>
        <button type="button" class="wide" onclick={() => (changing = 'icon')}>
          {#if tile.picture && tools?.url(tile.picture)}<img src={tools.url(tile.picture)} alt="" />{:else}<Icon name={tile.icon} />{/if}
          Change the icon
        </button>
      </div>
    {/if}
    {#if tools && gestures.length}
      <div class="part">
        <h3>What it does</h3>
        {#each gestures as gesture (gesture)}
          {const id = $derived(tile.does[gesture])}
          <button type="button" class="wide deed" onclick={() => (changing = gesture)}>
            <span class="soft">{names[gesture]}</span><span>{(id && deck.actions[id]?.name) || 'Nothing'}</span><Icon name="caret-right" />
          </button>
        {/each}
      </div>
    {/if}
    {#if tile.kind === 'folder'}
      <button type="button" class="wide" onclick={() => { deck.openFolder = tile.id; deck.choose(null) }}><Icon name="folder-open" />Open it, to change what is inside</button>
    {/if}
    <div class="part colours">
      <h3>Colour</h3>
      <div class="row">
        {#each tones as tone (tone)}
          <button type="button" class="swatch" data-tone={tone} aria-label={tone} aria-pressed={tile.tone === tone} onclick={() => change(() => (tile.tone = tone))}></button>
        {/each}
      </div>
    </div>
    <div class="part">
      <h3>Background</h3>
      <div class="segments">
        {#each backgrounds as [id, name] (id)}
          <button
            type="button"
            aria-pressed={(tile.background ?? 'glass') === id}
            disabled={id === 'picture' && !tile.picture}
            onclick={() => change(() => (tile.background = id))}
          >{name}</button>
        {/each}
      </div>
    </div>
    {#if spot}
      <div class="part sizes">
        <h3>Size</h3>
        <div class="row">
          {#each sizes as [w, h] (`${w}x${h}`)}
            <button
              type="button"
              class="size"
              aria-label="{w} by {h}"
              aria-pressed={spot.w === w && spot.h === h}
              disabled={w < small.w || h < small.h}
              onclick={() => room(deck.resize(tile.id, w, h))}
            ><i style:width="{w * 9}px" style:height="{h * 9}px"></i></button>
          {/each}
        </div>
      </div>
    {/if}
    {#each deck.foldersFor(tile) as folder (folder.id)}
      <button type="button" class="wide" onclick={() => deck.moveInto(folder)}><Icon name="folder-simple-plus" />Move into “{folder.label}”</button>
    {/each}
    {#if deck.folder}
      <button type="button" class="wide" onclick={() => room(deck.takeOut())}><Icon name="sign-out" />Take out of the folder</button>
    {/if}
    <div class="part deeds">
      <button type="button" onclick={() => room(deck.duplicate(tile))}><Icon name="copy" />Duplicate</button>
      <button type="button" class="danger" onclick={() => deck.remove(tile.id)}><Icon name="trash" />Delete</button>
      {#if full}<p role="status">{deck.folder ? 'No room for it' : 'No room on this page'}</p>{/if}
    </div>
  </div>

  {#if changing === 'icon'}
    <IconDialog
      icon={tile.picture ? '' : tile.icon}
      {tools}
      choose={(icon) => change(() => {
        tile.icon = icon
        delete tile.picture
        if (tile.background === 'picture') tile.background = 'glass'
      })}
      choosePicture={(id) => change(() => (tile.picture = id))}
      close={() => (changing = null)}
    />
  {:else if changing && tools}
    {const gesture = $derived(changing)}
    <DeedDialog
      title="{names[gesture]}: what should it do?"
      {tools}
      value={deck.content(tile.does[gesture])}
      done={(content, program) => setDeed(gesture, content, program)}
      remove={tile.does[gesture] ? () => setDeed(gesture, null) : undefined}
      close={() => (changing = null)}
    />
  {/if}
{/if}
