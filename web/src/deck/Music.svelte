<script lang="ts">
  // What plays on the PC: the “Card”. It fits itself to its tile, in deck.css: wide, square or a strip.
  import Control from './Control.svelte'
  import type { Deck } from './deck.svelte.ts'
  import { minutes } from './format.ts'
  import Icon from './Icon.svelte'
  import type { Command, Player } from './player.svelte.ts'

  const { deck, player }: { deck: Deck; player: Player } = $props()

  const song = $derived(player.song)
  let position = $state(0)
  /** Covers are square, but the picture of a video is wide */
  let ratio = $state(1)
  const measure = (e: Event) => {
    const { naturalWidth, naturalHeight } = e.currentTarget as HTMLImageElement
    ratio = naturalWidth / naturalHeight || 1
  }
  /** Where the finger holds the seek bar. The song moves only when it lets go. */
  let held = $state<number | null>(null)
  const at = $derived(held ?? position)

  $effect(() => {
    // Starts again with every news about the song
    const { playing } = player.song ?? {}
    const look = () => (position = player.position())
    look()
    if (!playing) return
    const timer = setInterval(look, 500)
    return () => clearInterval(timer)
  })

  async function ask(command: Command) {
    const { ok, reason, more } = await player.do(command)
    if (!ok) deck.say(more ?? `${reason ?? 'This did not work'}.`)
  }
  function letGo() {
    if (held !== null) void ask({ what: 'seek', to: held })
    held = null
  }
</script>

{#if song}
  {#if player.cover}<img class="haze" src={player.cover} alt="" />{/if}
  <div class={['music', { endless: !song.length }]}>
    {#if player.cover}
      <span class="cover" style:--ratio={ratio}><img src={player.cover} alt="" onload={measure} /></span>
    {:else}<span class="cover none"><Icon name="music-notes" /></span>{/if}
    <div class="song"><strong class="one-line">{song.title}</strong><span class="one-line">{song.artist}</span></div>
    {#if song.length}
      {const length = $derived(song.length)}
      <div class="seeking" inert={!song.can.seek || undefined}>
        <Control class="seek" label="Position" value={at / length} text={minutes(at)} axis="sideways" set={(v) => (held = v * length)} done={letGo}>
          <i class="groove" data-track></i>
        </Control>
        <div class="times"><span>{minutes(at)}</span><span>{minutes(length)}</span></div>
      </div>
    {/if}
    <div class="transport">
      <button type="button" class="last" aria-label="Previous" disabled={!song.can.previous} onclick={() => ask({ what: 'previous' })}><Icon name="skip-back" /></button>
      <button type="button" class="play" aria-label={song.playing ? 'Pause' : 'Play'} disabled={!song.can.toggle} onclick={() => ask({ what: song.playing ? 'pause' : 'play' })}><Icon name={song.playing ? 'pause' : 'play'} /></button>
      <button type="button" aria-label="Next" disabled={!song.can.next} onclick={() => ask({ what: 'next' })}><Icon name="skip-forward" /></button>
    </div>
  </div>
{:else if song === null}
  <div class="silence"><Icon name="music-notes" /><span>Nothing is playing</span></div>
{/if}
