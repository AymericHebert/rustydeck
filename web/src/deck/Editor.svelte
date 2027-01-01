<script lang="ts">
  // What can be changed about the chosen tile.
  import { type Deck, type Gesture, least, tones } from './deck.svelte.ts'
  import { choices } from './icons.ts'
  import Icon from './Icon.svelte'

  const { deck }: { deck: Deck } = $props()

  const sizes = [[1, 1], [2, 1], [1, 2], [2, 2], [3, 2]] as const
  const gestures: [Gesture, string][] = [['tap', 'Tap'], ['hold', 'Hold'], ['up', 'Swipe up'], ['down', 'Swipe down']]
  const emoji = ['🎮', '🎧', '🔥', '☕']
  const tile = $derived(deck.tile)
  const spot = $derived(deck.current && tile && deck.layout(deck.current)[tile.id])
  let full = $state(false)
  let typed = false

  function change(what: () => void) {
    deck.remember()
    what()
  }
  const room = (fits: boolean) => (full = !fits)
</script>

{#if tile && spot}
  {const small = $derived(least(tile.kind))}
  <div class="editor" data-keeps-finger>
    <div class="part name">
      <label for="tile-name">Name</label>
      <input
        id="tile-name"
        value={tile.label}
        maxlength="24"
        autocomplete="off"
        onfocus={() => (typed = false)}
        oninput={(e) => {
          if (!typed) deck.remember()
          typed = true
          tile.label = e.currentTarget.value
        }}
        onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        onblur={() => scrollTo(0, 0)}
      />
    </div>
    <div class="part colours">
      <h3>Colour</h3>
      <div class="row">
        {#each tones as tone (tone)}
          <button type="button" class="swatch" data-tone={tone} aria-label={tone} aria-pressed={tile.tone === tone} onclick={() => change(() => (tile.tone = tone))}></button>
        {/each}
      </div>
    </div>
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
    {#if tile.kind === 'button' || tile.kind === 'folder'}
      <div class="part pictures">
        <h3>Icon</h3>
        <div class="row">
          {#each choices as icon (icon)}
            <button type="button" aria-label={icon} aria-pressed={tile.icon === icon} onclick={() => change(() => (tile.icon = icon))}><Icon name={icon} /></button>
          {/each}
          {#each emoji as icon (icon)}
            <button type="button" aria-label={icon} aria-pressed={tile.icon === icon} onclick={() => change(() => (tile.icon = icon))}>{icon}</button>
          {/each}
        </div>
      </div>
    {/if}
    {#if Object.keys(tile.does).length}
      <dl class="part gestures">
        {#each gestures as [gesture, name] (gesture)}
          {const id = $derived(tile.does[gesture])}
          {#if id}<div><dt>{name}</dt><dd>{deck.actions[id]?.name}</dd></div>{/if}
        {/each}
      </dl>
    {:else if tile.kind === 'button'}
      <p class="soft">This tile does nothing yet. You will be able to choose that in a later version.</p>
    {/if}
    <div class="part deeds">
      <button type="button" onclick={() => room(deck.add(tile))}><Icon name="copy" />Duplicate</button>
      <button type="button" class="danger" onclick={() => deck.remove(tile.id)}><Icon name="trash" />Delete</button>
      {#if full}<p role="status">No room on this page</p>{/if}
    </div>
  </div>
{/if}
