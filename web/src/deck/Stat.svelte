<script lang="ts">
  // The PC stats in their four designs: Duo, Rings, Bars and Lines.
  import type { Tile } from './deck.svelte.ts'
  import { closeUp, graph, type Measured } from './gauges.ts'
  import Icon from './Icon.svelte'

  const { tile, shown }: { tile: Tile; shown: Measured[] } = $props()
  const look = $derived(tile.look ?? 'duo')
  const mixed = $derived(new Set(shown.map((s) => s.part)).size > 1)
  const name = (one: Measured) => (mixed ? one.name : one.what)
  const heat = (one: Measured) => (tile.heat === false ? undefined : one.heat)
  /** Each part of the PC has rings of its own */
  const rings = $derived([...new Set(shown.map((s) => s.part))].map((part) => ({ part, two: shown.filter((s) => s.part === part).slice(0, 2) })))
</script>

{#snippet number(one: Measured)}{one.value}<small>{one.unit}</small>{/snippet}

<div class={['stat', look]} style:--many={rings.length}>
  {#if look === 'duo'}
    {const [main, ...rest] = $derived(shown)}
    {#if main}
      {#if tile.graph !== false && main.past.length}
        <svg class="graph" data-heat={heat(main)} viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path class="under" d={graph(main.past, main.max, true)} /><path class="over" d={graph(main.past, main.max)} />
        </svg>
      {/if}
      <div class="stat-main">
        <span class="stat-title one-line">{tile.label}</span>
        <strong data-heat={heat(main)}>{@render number(main)}</strong>
        {#if rest.length}
          <div class="stat-chips">
            {#each rest as one (one.id)}<span class="stat-chip" data-heat={heat(one)}><Icon name={one.icon} />{#if mixed}<span class="whose">{one.part}</span>{/if}<b>{@render number(one)}</b></span>{/each}
          </div>
        {/if}
      </div>
    {/if}
  {:else if look === 'rings'}
    {#each rings as { part, two } (part)}
      <div class="stat-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {#each two as one, i (one.id)}
            <circle class={{ inner: i }} cx="60" cy="60" r={i ? 42 : 53} pathLength="100" stroke-dasharray="75 100" />
            {#if one.share}<circle class={['full', { inner: i }]} data-heat={heat(one)} cx="60" cy="60" r={i ? 42 : 53} pathLength="100" stroke-dasharray="{75 * one.share} 100" />{/if}
          {/each}
        </svg>
        <div><strong class={{ long: (two[0]!.value + two[0]!.unit).length > 5 }}>{@render number(two[0]!)}</strong>{#if two[1]}<b>{@render number(two[1])}</b>{/if}</div>
        <span class="stat-part one-line">{rings.length > 1 ? part : tile.label}</span>
      </div>
    {/each}
  {:else if look === 'bars'}
    <span class="stat-title one-line">{tile.label}</span>
    <div class="stat-rows">
      {#each shown as one (one.id)}
        <div><span class="one-line">{name(one)}</span><b>{@render number(one)}</b><i style:--share={one.share} data-heat={heat(one)}></i></div>
      {/each}
    </div>
  {:else}
    <span class="stat-title one-line">{tile.label}</span>
    <div class="stat-lanes">
      {#each shown as one (one.id)}
        <div>
          <span class="stat-what"><span class="one-line">{name(one)}</span><b data-heat={heat(one)}>{@render number(one)}</b><em>{#if one.past.length}{one.least} to {one.most}{/if}</em></span>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="over" data-heat={heat(one)} d={closeUp(one.past, one.max)} /></svg>
        </div>
      {/each}
    </div>
  {/if}
</div>
