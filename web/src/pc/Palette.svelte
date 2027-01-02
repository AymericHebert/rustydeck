<script lang="ts">
  // Everything that can be added to the page in view, or to the folder that is open.
  import { type Content, type Deed, deeds, suggest } from '../deck/actions.ts'
  import type { Kind, Tile } from '../deck/deck.svelte.ts'
  import Icon from '../deck/Icon.svelte'
  import { gauges } from '../deck/gauges.ts'
  import { channels } from '../deck/mixer.svelte.ts'
  import type { Desk } from './desk.svelte.ts'

  const { desk }: { desk: Desk } = $props()
  const deck = $derived(desk.deck)

  const offered: Deed[] = ['program', 'website', 'file', 'keys', 'text', 'system', 'macro']
  const mute: Content = { do: 'system', what: 'mute' }
  /** `sizes` are tried one after the other. Without them, a tile starts as small as it can be. */
  const others: { about: string; does?: Content; sizes?: [number, number][]; tile: Partial<Tile> & { kind: Kind } }[] = [
    { about: 'Now playing', sizes: [[4, 2], [2, 2], [2, 1]], tile: { kind: 'media', label: 'Now playing', icon: 'music-notes' } },
    { about: 'PC stat', sizes: [[2, 2], [2, 1], [1, 1]], tile: { kind: 'stat', label: gauges.cpu.name, icon: gauges.cpu.icon, tone: gauges.cpu.tone, gauges: ['cpu'] } },
    { about: 'Folder', tile: { kind: 'folder', label: 'Folder', icon: 'folder', inside: [] } },
    { about: 'Volume slider', does: mute, tile: { kind: 'slider', label: 'Volume', icon: 'speaker-high', tone: 'teal' } },
    { about: 'Mute switch', does: mute, tile: { kind: 'toggle', label: 'Sound', icon: 'speaker-high', tone: 'teal' } },
    { about: 'Discord call', sizes: [[6, 1], [5, 1], [4, 1], [3, 1]], tile: { kind: 'voice', label: 'Discord call', icon: 'discord-logo' } },
    { about: 'Mixer volume', tile: { kind: 'channel', label: channels.game.name, icon: 'sliders-horizontal', tone: channels.game.tone, channel: 'game' } },
    { about: 'Clock', tile: { kind: 'clock', label: 'Clock', icon: 'clock' } },
    { about: 'Empty tile', tile: { kind: 'button' } },
  ]

  function add(tile: Partial<Tile> & { kind: Kind }, does?: Content, sizes?: [number, number][]) {
    const fits = desk.room(deck.add(tile, does && { content: does, name: suggest(does).name }, sizes))
    if (fits && tile.kind === 'voice' && deck.pc.voice?.state === 'off') deck.say('Now connect Discord: choose Settings at the bottom left.')
  }
</script>

<h2>{deck.folder ? `Add to “${deck.folder.label}”` : 'Add a tile'}</h2>
{#each offered as deed (deed)}
  <button type="button" class="line" disabled={!deck.hasRoom('button')} onclick={() => (desk.asking = { what: 'new', deed })}><Icon name={deeds[deed].icon} />{deeds[deed].name}</button>
{/each}
<hr />
{#each others.filter((o) => !deck.folder || o.tile.kind === 'button') as { about, tile, does, sizes } (about)}
  <button type="button" class="line" title={deck.hasRoom(tile.kind) ? undefined : 'No free place of this size'} disabled={!deck.hasRoom(tile.kind)} onclick={() => add(tile, does, sizes)}>
    <Icon name={tile.icon ?? 'star'} />{about}
  </button>
{/each}
{#if !deck.hasRoom('button')}<p class="soft">{deck.current?.mixer ? 'The mixer fills this page. Tiles go on another one.' : deck.folder ? 'A folder holds nine tiles.' : 'This page is full. Smaller tiles make room.'}</p>{/if}

<style>
  hr { height: 1px; margin: 6px 10px; border: 0; background: var(--line); }
  p { padding: 6px 10px; }
</style>
