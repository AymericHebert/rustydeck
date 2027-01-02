<script lang="ts">
  // Three concepts for music. Each fits itself to the size of its tile, in concepts.css.
  import Control from '../deck/Control.svelte'
  import { minutes } from '../deck/format.ts'
  import { touch } from '../deck/touch.ts'
  import { pc, tracks } from '../example/pretend.svelte.ts'
  import Pic from './Pic.svelte'

  const { look }: { look: 'card' | 'poster' | 'library' } = $props()

  const lists = [
    { name: 'Focus', icon: 'moon-stars', tone: 'violet' },
    { name: 'Gym', icon: 'barbell', tone: 'coral' },
    { name: 'On the road', icon: 'car-simple', tone: 'blue' },
    { name: 'Slow morning', icon: 'coffee', tone: 'teal' },
  ]
  let list = $state('Focus')
  const liked = $state<Record<string, boolean>>({ 'Low Tide': true })
  const next = $derived([1, 2].map((n) => tracks[(pc.track + n) % tracks.length]!))
  let pressed = $state(false)
</script>

{#snippet seek()}
  <div class="w-seek">
    <Control class="seek" label="Position" value={pc.position / pc.song.length} axis="sideways" set={(v) => (pc.position = v * pc.song.length)}>
      <i class="groove" data-track></i>
    </Control>
    <div class="times"><span>{minutes(pc.position)}</span><span>{minutes(pc.song.length)}</span></div>
  </div>
{/snippet}
{#snippet keys()}
  <div class="w-keys">
    <button type="button" class="last" aria-label="Previous" onclick={() => pc.skip(-1)}><Pic name="skip-back" /></button>
    <button type="button" class="play" aria-label={pc.playing ? 'Pause' : 'Play'} onclick={() => (pc.playing = !pc.playing)}><Pic name={pc.playing ? 'pause' : 'play'} /></button>
    <button type="button" aria-label="Next" onclick={() => pc.skip(1)}><Pic name="skip-forward" /></button>
  </div>
{/snippet}
{#snippet song()}
  <div class="w-song"><strong class="one-line">{pc.song.title}</strong><span class="one-line">{pc.song.artist}</span></div>
{/snippet}

{#if look === 'card'}
  <img class="haze" src={pc.song.cover} alt="" />
  <div class="w-card">
    <img class="w-cover" src={pc.song.cover} alt="" />
    {@render song()}
    {@render seek()}
    {@render keys()}
  </div>
{:else if look === 'poster'}
  <button
    type="button"
    class={['w-poster', { paused: !pc.playing, pressed }]}
    aria-label="{pc.playing ? 'Pause' : 'Play'} {pc.song.title}"
    {@attach touch(() => ({ press: (on) => (pressed = on), tap: () => (pc.playing = !pc.playing), swipe: (way) => pc.skip(way === 'up' ? 1 : -1) }))}
  >
    {#key pc.track}<img src={pc.song.cover} alt="" />{/key}
    <span class="w-shade">
      {@render song()}
      <i class="w-progress" style:--value={pc.position / pc.song.length}></i>
    </span>
    <span class="w-state"><Pic name="play" /></span>
  </button>
{:else}
  <img class="haze" src={pc.song.cover} alt="" />
  <div class="w-library">
    <div class="w-now">
      <img class="w-cover" src={pc.song.cover} alt="" />
      {@render song()}
      <button type="button" class={['w-like', { liked: liked[pc.song.title] }]} aria-label="Like" aria-pressed={!!liked[pc.song.title]} onclick={() => (liked[pc.song.title] = !liked[pc.song.title])}><Pic name="heart" /></button>
      {@render keys()}
    </div>
    {@render seek()}
    <div class="w-lists">
      {#each lists as { name, icon, tone } (name)}
        <button type="button" data-tone={tone} aria-pressed={list === name} onclick={() => { list = name; pc.skip(1); pc.playing = true }}>
          <Pic name={icon} /><span class="one-line">{name}</span>{#if list === name}<Pic name="waveform" />{/if}
        </button>
      {/each}
    </div>
    <div class="w-next">
      <span class="soft">Next up</span>
      {#each next as { title, artist, cover }, n (title)}
        <button type="button" onclick={() => pc.skip(n + 1)}><img src={cover} alt="" /><span><b class="one-line">{title}</b><span class="soft one-line">{artist}</span></span></button>
      {/each}
    </div>
  </div>
{/if}
