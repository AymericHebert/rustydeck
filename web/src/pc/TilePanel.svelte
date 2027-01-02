<script lang="ts">
  // What can be changed about the chosen tile.
  import { type Background, type Gesture, least, tones } from '../deck/deck.svelte.ts'
  import Icon from '../deck/Icon.svelte'
  import { allGauges, type Gauge, gauges, type Look, looks, title } from '../deck/gauges.ts'
  import { allChannels, type Channel, channels } from '../deck/mixer.svelte.ts'
  import { type Desk, onlyShows } from './desk.svelte.ts'
  import { gestures as names } from './transfer.ts'
  import Typed from './Typed.svelte'

  const { desk }: { desk: Desk } = $props()
  const deck = $derived(desk.deck)

  const kinds = { button: 'Tile', toggle: 'Mute switch', slider: 'Volume slider', clock: 'Clock', folder: 'Folder', stat: 'PC stat', media: 'Now playing', voice: 'Discord call', channel: 'Mixer volume' } as Record<string, string>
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

  // Only for finding out what this PC tells
  const isStat = $derived(tile?.kind === 'stat')
  $effect(() => (isStat ? desk.measure(allGauges) : undefined))

  const cards: [string, number, number][] = [['Wide', 4, 2], ['Square', 2, 2], ['Strip', 2, 1]]

  /** A name, icon and colour that the owner hasn't changed come along. */
  function show(shown: Gauge[], look: Look) {
    if (!tile?.gauges || !shown.length) return
    const [old, now] = [gauges[tile.gauges[0]!], gauges[shown[0]!]]
    const named = tile.label !== title(tile.gauges, tile.look)
    change(() => {
      if (!named) tile.label = title(shown, look)
      if (tile.tone === old.tone) tile.tone = now.tone
      tile.icon = now.icon
      tile.gauges = shown
      if (look === 'duo') delete tile.look
      else tile.look = look
    })
  }
  /** The same for a volume in rustymix */
  function turnTo(channel: Channel) {
    if (!tile?.channel || tile.channel === channel) return
    const [old, now] = [channels[tile.channel], channels[channel]]
    change(() => {
      if (tile.label === old.name) tile.label = now.name
      if (tile.tone === old.tone) tile.tone = now.tone
      tile.channel = channel
    })
  }
  const pick = (gauge: Gauge) => show(tile!.gauges!.includes(gauge) ? tile!.gauges!.filter((g) => g !== gauge) : [...tile!.gauges!, gauge], tile!.look ?? 'duo')
  const called = (gauge: Gauge) => (gauges[gauge].what === 'Usage' ? `${gauges[gauge].name} usage` : gauges[gauge].name)
  /** Both are on, unless the tile says no */
  function turn(what: 'graph' | 'heat', on: boolean) {
    change(() => {
      if (on) delete tile![what]
      else tile![what] = false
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

  {#if tile.channel}
    <div class="part">
      <h3>Which volume in rustymix</h3>
      <div class="picks" role="group" aria-label="Which volume">
        {#each allChannels as id (id)}
          <button type="button" class="volume" aria-pressed={tile.channel === id} onclick={() => turnTo(id)}><i data-tone={channels[id].tone}></i>{channels[id].name}</button>
        {/each}
      </div>
      <p class="soft">Drag it on the iPad for the volume, and tap it to mute.</p>
    </div>
  {/if}
  {#if tile.gauges}
    {const shown = $derived(tile.gauges)}
    {const look = $derived(tile.look ?? 'duo')}
    <div class="part">
      <h3>Design</h3>
      <div class="segments" role="group" aria-label="Design">
        {#each Object.entries(looks) as [id, name] (id)}<button type="button" aria-pressed={look === id} onclick={() => show(shown, id as Look)}>{name}</button>{/each}
      </div>
      {#if look === 'duo'}
        <div class="segments" role="group" aria-label="Graph">
          <button type="button" aria-pressed={tile.graph !== false} onclick={() => turn('graph', true)}>With a graph</button>
          <button type="button" aria-pressed={tile.graph === false} onclick={() => turn('graph', false)}>Only numbers</button>
        </div>
      {/if}
    </div>
    <div class="part">
      <h3>What it shows, in the order you click</h3>
      <div class="picks" role="group" aria-label="What it shows">
        {#each allGauges as gauge (gauge)}
          {const place = $derived(shown.indexOf(gauge) + 1)}
          <button
            type="button"
            aria-label={called(gauge)}
            aria-pressed={place > 0}
            disabled={!place && desk.tells(gauge) === false}
            title={desk.tells(gauge) === false ? "This PC doesn't tell it" : place && shown.length === 1 ? 'A tile shows at least one' : undefined}
            onclick={() => pick(gauge)}
          ><i>{place || ''}</i>{called(gauge)}</button>
        {/each}
      </div>
      <p class="soft">{look === 'duo' ? 'Number 1 is the large one.' : look === 'rings' ? 'Each part of the PC gets a ring, and a second one inside.' : ''} A small tile shows only the first ones.</p>
      {#if desk.tells('cpu-temperature') === false}
        <p class="soft">For the CPU temperature, rustydeck asks Argus or LibreHardwareMonitor. None of them tells it now.</p>
      {/if}
    </div>
    {const hot = $derived(shown.flatMap((g) => {
      const about = gauges[g]
      return 'limits' in about ? [`${about.part}: orange from ${deck.limits[about.limits][0]} °C, red from ${deck.limits[about.limits][1]} °C.`] : []
    }))}
    {#if hot.length}
      <div class="part">
        <h3>Temperature</h3>
        <div class="segments" role="group" aria-label="Temperature">
          <button type="button" aria-pressed={tile.heat !== false} onclick={() => turn('heat', true)}>Warns when hot</button>
          <button type="button" aria-pressed={tile.heat === false} onclick={() => turn('heat', false)}>Same colour</button>
        </div>
        {#if tile.heat !== false}
          {#each hot as line (line)}<p class="soft">{line}</p>{/each}
          <button type="button" class="push" onclick={() => (desk.view = 'settings')}>Change this in Settings</button>
        {/if}
      </div>
    {/if}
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

  {#if tile.kind === 'voice'}
    <div class="part"><p class="soft">Shows more when it is larger. Who talks has a green ring. Tap a face on the iPad to change how loud somebody is, only for you.</p></div>
  {:else}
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
  {/if}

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
  .picks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
  .picks button { display: flex; align-items: center; gap: 8px; min-height: 32px; padding: 0 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--control); text-align: left; white-space: nowrap; }
  .picks button:hover:enabled { background: var(--hover); }
  .picks button:disabled { opacity: 0.45; }
  .picks i { flex: none; display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%; box-shadow: inset 0 0 0 1px var(--line); font-style: normal; font-size: 11px; font-weight: 600; }
  .picks [aria-pressed='true'] { border-color: var(--ink); }
  .picks [aria-pressed='true'] i { background: var(--ink); color: var(--ink-inverse); }
  .picks .volume i { width: 10px; height: 10px; margin: 0 4px; background: var(--tone); box-shadow: none; }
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
