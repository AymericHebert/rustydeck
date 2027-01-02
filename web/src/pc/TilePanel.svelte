<script lang="ts">
  // What can be changed about the chosen tile.
  import { type Background, type Gesture, least, tones } from '../deck/deck.svelte.ts'
  import Icon from '../deck/Icon.svelte'
  import { allGauges, type Gauge, gauges } from '../deck/gauges.ts'
  import { type Desk, onlyShows } from './desk.svelte.ts'
  import { gestures as names } from './transfer.ts'
  import Typed from './Typed.svelte'

  const { desk }: { desk: Desk } = $props()
  const deck = $derived(desk.deck)

  const kinds = { button: 'Tile', toggle: 'Mute switch', slider: 'Volume slider', clock: 'Clock', folder: 'Folder', stat: 'PC stat', media: 'Now playing' } as Record<string, string>
  const backgrounds: [Background, string][] = [['glass', 'Glass'], ['colour', 'Colour'], ['picture', 'Picture']]
  const tile = $derived(deck.tile)
  const spot = $derived(deck.current && tile && !deck.folder ? deck.layout(deck.current)[tile.id] : undefined)
  const tools = $derived(deck.pc.tools)

  /** A tap on a folder opens it, and dragging moves a slider. */
  const gestures = $derived.by((): Gesture[] => {
    if (!tile || onlyShows(tile)) return []
    if (tile?.kind === 'slider') return ['tap', 'hold']
    return tile?.kind === 'folder' || tile?.kind === 'toggle' ? ['hold', 'up', 'down'] : ['tap', 'hold', 'up', 'down']
  })

  function change(what: () => void) {
    deck.remember()
    what()
  }

  // Only for finding out whether anything tells the temperature
  const isStat = $derived(tile?.kind === 'stat')
  $effect(() => (isStat ? desk.measure(['cpu-temperature']) : undefined))

  const cards: [string, number, number][] = [['Wide', 4, 2], ['Square', 2, 2], ['Strip', 2, 1]]

  /** The name, icon and colour come along, unless the owner has changed them. */
  function measure(to: Gauge) {
    if (!tile?.gauge) return
    const [old, now] = [gauges[tile.gauge], gauges[to]]
    change(() => {
      if (tile.label === old.name) tile.label = now.name
      if (tile.tone === old.tone) tile.tone = now.tone
      tile.icon = now.icon
      tile.gauge = to
    })
  }
  function graph(on: boolean) {
    change(() => {
      if (on) delete tile!.graph
      else tile!.graph = false
    })
  }

  function resize(input: HTMLInputElement, side: 'w' | 'h') {
    if (!tile || !spot) return
    const wanted = Math.round(input.valueAsNumber)
    const fits = wanted >= Number(input.min) && wanted <= Number(input.max)
    if (fits && wanted !== spot[side]) desk.room(deck.resize(tile.id, side === 'w' ? wanted : spot.w, side === 'h' ? wanted : spot.h))
    input.value = String(deck.layout(deck.current!)[tile.id]![side])
  }
</script>

{#if tile}
  <h2>{kinds[tile.kind]}</h2>
  <div class="part">
    <Typed label="Name" value={tile.label} {deck} change={(text) => (tile.label = text)} />
    {#if tile.kind === 'button' || tile.kind === 'folder' || tile.kind === 'toggle'}
      <div class="pair">
        <span>Icon</span>
        <button type="button" class="push" aria-label="Change the icon" onclick={() => (desk.asking = { what: 'icon' })}>
          {#if tile.picture && tools?.url(tile.picture)}<img src={tools.url(tile.picture)} alt="" />{:else}<Icon name={tile.icon} />{/if}
          Change…
        </button>
      </div>
    {/if}
    {#if tile.kind === 'media' && spot}
      <div class="segments" role="group" aria-label="Shape">
        {#each cards as [name, w, h] (name)}
          <button type="button" aria-pressed={spot.w === w && spot.h === h} onclick={() => desk.room(deck.resize(tile.id, w, h))}>{name}</button>
        {/each}
      </div>
    {/if}
    {#if spot}
      {const small = $derived(least(tile.kind))}
      <div class="pair">
        <span>Size</span>
        <div class="size">
          <input class="field" type="number" aria-label="Width" min={small.w} max={deck.grid.cols} value={spot.w} onchange={(e) => resize(e.currentTarget, 'w')} />
          <span class="soft">×</span>
          <input class="field" type="number" aria-label="Height" min={small.h} max={deck.grid.rows} value={spot.h} onchange={(e) => resize(e.currentTarget, 'h')} />
        </div>
      </div>
    {/if}
  </div>

  {#if tile.gauge}
    {const told = $derived(desk.tells('cpu-temperature'))}
    <div class="part">
      <h3>What it shows</h3>
      <select class="field" aria-label="What it shows" value={tile.gauge} onchange={(e) => measure(e.currentTarget.value as Gauge)}>
        {#each allGauges.filter((g) => g !== 'cpu-temperature' || told || tile.gauge === g) as gauge (gauge)}<option value={gauge}>{gauges[gauge].name}</option>{/each}
      </select>
      <div class="segments" role="group" aria-label="Graph">
        <button type="button" aria-pressed={tile.graph !== false} onclick={() => graph(true)}>With a graph</button>
        <button type="button" aria-pressed={tile.graph === false} onclick={() => graph(false)}>Only the number</button>
      </div>
      {#if told === false}
        <p class="soft">For the CPU temperature, rustydeck asks Argus or LibreHardwareMonitor. None of them tells it now.</p>
      {/if}
    </div>
  {/if}
  {#if gestures.length}
    <div class="part">
      <h3>What it does</h3>
      <div class="deeds">
        {#each gestures as gesture (gesture)}
          {const id = $derived(tile.does[gesture])}
          <button type="button" onclick={() => (desk.asking = { what: 'deed', gesture })}>
            <span class="soft">{names[gesture]}</span><span class={{ soft: !id }}>{(id && deck.actions[id]?.name) || 'Nothing'}</span>
          </button>
        {/each}
      </div>
    </div>
  {/if}
  {#if tile.kind === 'folder'}
    <div class="part"><button type="button" class="push" onclick={() => desk.openFolder(tile)}>Open the folder</button></div>
  {/if}

  <div class="part">
    <h3>Look</h3>
    <div class="pair">
      <span>Colour</span>
      <div class="swatches">
        {#each tones as tone (tone)}
          <button type="button" class="swatch" data-tone={tone} aria-label={tone} title={tone === 'plain' ? 'black or white' : tone} aria-pressed={tile.tone === tone} onclick={() => change(() => (tile.tone = tone))}></button>
        {/each}
      </div>
    </div>
    <div class="segments" role="group" aria-label="Background">
      {#each backgrounds as [id, name] (id)}
        <button
          type="button"
          aria-pressed={(tile.background ?? 'glass') === id}
          disabled={id === 'picture' && !tile.picture}
          title={id === 'picture' && !tile.picture ? 'Choose an own picture under Icon first' : undefined}
          onclick={() => change(() => (tile.background = id))}
        >{name}</button>
      {/each}
    </div>
  </div>

  <div class="part">
    {#each deck.foldersFor(tile) as folder (folder.id)}
      <button type="button" class="push" onclick={() => deck.moveInto(folder)}>Move into “{folder.label}”</button>
    {/each}
    {#if deck.folder}<button type="button" class="push" onclick={() => desk.room(deck.takeOut())}>Take out of the folder</button>{/if}
    <div class="two">
      <button type="button" class="push" title="Ctrl+D" onclick={() => desk.duplicate()}>Duplicate</button>
      <button type="button" class="push danger" title="Delete" onclick={() => desk.remove()}>Delete</button>
    </div>
  </div>
{/if}

<style>
  .size { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; gap: 8px; }
  .swatches { display: grid; grid-template-columns: repeat(5, 24px); justify-content: space-between; gap: 10px 0; }
  .swatch { width: 24px; height: 24px; border-radius: 50%; background: var(--tone); }
  .swatch[aria-pressed='true'] { box-shadow: 0 0 0 2px var(--raised), 0 0 0 4px var(--ink); }
  .deeds { border: 1px solid var(--line); border-radius: 6px; background: var(--control); overflow: hidden; }
  .deeds button { display: grid; grid-template-columns: 84px 1fr; gap: 8px; align-items: center; width: 100%; min-height: 34px; padding: 6px 10px; text-align: left; }
  .deeds button + button { border-top: 1px solid var(--line); }
  .deeds button:hover { background: var(--hover); }
  .deeds button:focus-visible { outline-offset: -3px; }
  .deeds span { min-width: 0; overflow-wrap: anywhere; }
</style>
