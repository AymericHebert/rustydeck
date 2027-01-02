<script lang="ts">
  // Changes the cards on the page “Try it”.
  import { tones } from '../deck/deck.svelte.ts'
  import { type Look, own, type Thing, things } from './machine.svelte.ts'

  const looks: [Look, string][] = [['duo', 'Duo'], ['rings', 'Rings'], ['bars', 'Bars'], ['lines', 'Lines']]
  const group = $derived(own.groups[0]!)

  function toggle(id: Thing) {
    const shows = group.shows.includes(id) ? group.shows.filter((s) => s !== id) : [...group.shows, id]
    if (!shows.length) return
    const parts = new Set(shows.map((s) => things[s].part))
    own.groups = [{ title: parts.size > 1 ? 'This PC' : [...parts][0]!, shows }]
  }
</script>

<div class="options">
  <section><h3>Design</h3><div>{#each looks as [id, name] (id)}<button type="button" aria-pressed={own.look === id} onclick={() => (own.look = id)}>{name}</button>{/each}</div></section>
  <section>
    <h3>What it shows, in the order you tap</h3>
    <div>{#each Object.entries(things) as [id, { part, name }] (id)}<button type="button" aria-pressed={group.shows.includes(id as Thing)} onclick={() => toggle(id as Thing)}>{part === 'RAM' ? 'Memory' : part === 'Network' ? name : part === 'Drive C' ? part : `${part} ${name.toLowerCase()}`}</button>{/each}</div>
  </section>
  <section><h3>Colour</h3><div class="dots">{#each tones as tone (tone)}<button type="button" class="dot" data-tone={tone} aria-label={tone} aria-pressed={own.tone === tone} onclick={() => (own.tone = tone)}></button>{/each}</div></section>
  <section><h3>Temperature</h3><div><button type="button" aria-pressed={own.heat} onclick={() => (own.heat = true)}>Warns with orange and red</button><button type="button" aria-pressed={!own.heat} onclick={() => (own.heat = false)}>Always the same</button></div></section>
</div>
