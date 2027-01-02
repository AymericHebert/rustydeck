<script lang="ts">
  import { graph, top } from '../deck/gauges.ts'
  import { type Card, machine, type Thing } from './machine.svelte.ts'
  import Pic from './Pic.svelte'

  const { card }: { card: Card } = $props()
  type Item = ReturnType<typeof machine.read>
  const groups = $derived(card.groups.map((g) => ({ title: g.title, items: g.shows.map((id) => machine.read(id)) })))
  /** Each part of the PC has rings of its own */
  const rings = $derived(groups.flatMap((g) => [...new Set(g.items.map((i) => i.part))].map((part) => ({ title: part === 'RAM' ? 'Memory' : part, items: g.items.filter((i) => i.part === part) }))))
  const first = $derived(groups[0]!)
  const mixed = $derived(new Set(first.items.map((i) => i.part)).size > 1)
  const name = (item: Item) => (!mixed ? item.name : item.part === 'RAM' ? 'Memory' : item.part === 'Network' ? item.name : `${item.part} ${item.name.toLowerCase()}`)
  const heat = (item: Item) => (card.heat ? item.heat : undefined)
  const icons: Partial<Record<Thing, string>> = { 'gpu.temp': 'thermometer', 'cpu.temp': 'thermometer', 'gpu.memory': 'memory', 'gpu.power': 'lightning', 'gpu.fan': 'fan', 'cpu.speed': 'gauge', ram: 'memory', disk: 'hard-drives' }
  /** A graph that fills its height, because 62 to 66 °C would otherwise be a flat line */
  const close = (past: number[], max: number) => {
    const low = Math.max(0, Math.min(...past) - max * 0.08)
    return graph(past.map((v) => v - low), Math.max(...past) + max * 0.08 - low)
  }
</script>

{#snippet number(item: Item)}{item.value}<small>{item.unit}</small>{/snippet}

<div class={['m', card.look]} data-tone={card.tone}>
  {#if card.look === 'duo'}
    {const [main, ...rest] = $derived(first.items)}
    {#if main}
      <svg class="graph" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {const most = $derived(main.unit === 'Mbps' ? top(main.past) : main.max)}
        <path class="under" d={graph(main.past, most, true)} /><path class="over" d={graph(main.past, most)} />
      </svg>
      <div class="m-main"><span class="one-line">{main.part === 'RAM' ? 'Memory' : main.part}</span><strong>{@render number(main)}</strong></div>
      {#if rest.length}
        <div class="m-rest">
          {#each rest as item (item.id)}<span class="m-chip" data-heat={heat(item)}><Pic name={icons[item.id] ?? 'pulse'} />{#if mixed}<span class="whose">{item.part === 'Network' ? item.name : item.part}</span>{/if}<b>{@render number(item)}</b></span>{/each}
        </div>
      {/if}
    {/if}
  {:else if card.look === 'rings'}
    {#each rings as { title, items } (title)}
      <div class="m-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {#each items.slice(0, 2) as item, i (item.id)}
            <circle class={{ inner: i }} cx="60" cy="60" r={i ? 42 : 53} pathLength="100" stroke-dasharray="75 100" />
            <circle class={['full', { inner: i }]} data-heat={heat(item)} cx="60" cy="60" r={i ? 42 : 53} pathLength="100" stroke-dasharray="{75 * item.share} 100" />
          {/each}
        </svg>
        <div><strong>{#if items[0]}{@render number(items[0])}{/if}</strong>{#if items[1]}<b>{@render number(items[1])}</b>{/if}</div>
        <span class="m-name">{title}</span>
      </div>
    {/each}
  {:else if card.look === 'bars'}
    <span class="m-title one-line">{first.title}</span>
    <div class="m-rows">
      {#each first.items as item (item.id)}
        <div>
          <span class="one-line">{name(item)}</span><b>{@render number(item)}</b>
          <i style:--value={item.share} data-heat={heat(item)}></i>
        </div>
      {/each}
    </div>
  {:else}
    <span class="m-title one-line">{first.title}</span>
    <div class="m-lanes">
      {#each first.items.slice(0, 4) as item (item.id)}
        <div>
          <span class="m-what"><span class="one-line">{name(item)}</span><b>{@render number(item)}</b><em>{item.least} to {item.most}</em></span>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path class="over" data-heat={heat(item)} d={close(item.past, item.max)} /></svg>
        </div>
      {/each}
    </div>
  {/if}
</div>
