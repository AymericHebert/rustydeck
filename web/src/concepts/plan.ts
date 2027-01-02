// Six pages, one for each concept, among ordinary tiles.
import type { Action } from '../deck/actions.ts'
import { type Page, type Tile, type Tone, tall } from '../deck/deck.svelte.ts'
import { draw, pack } from '../deck/layout.ts'
import type { Card } from './machine.svelte.ts'

/** A line of a note: whether it should work, or still has to be tried. */
export interface Line { sure: boolean; text: string }
export interface Concept extends Tile { look?: string; card?: Card; says?: string; lines?: Line[] }

export const button = (id: string, label: string, icon: string, tone: Tone = 'plain', more: Partial<Tile['does']> = {}): Concept =>
  ({ id, kind: 'button', label, icon, tone, does: { tap: `Open ${label}`, ...more } })
export const widget = (id: string, look: string, label: string): Concept => ({ id, kind: 'media', look, label, icon: '', tone: 'plain', does: {} })
export const note = (label: string, says: string, lines: Line[]): Concept => ({ ...widget('note', 'note', label), says, lines })

const usual: Record<string, Concept> = {
  vo: { id: 'volume', kind: 'slider', label: 'Volume', icon: 'speaker-high', tone: 'teal', does: { tap: 'flip volume' } },
  ck: { id: 'clock', kind: 'clock', label: 'Clock', icon: 'clock', tone: 'plain', does: {} },
  ze: button('browser', 'Browser', 'globe', 'plain', { hold: 'Private window' }),
  di: button('discord', 'Discord', 'discord-logo', 'blue'),
  sp: button('spotify', 'Spotify', 'spotify-logo', 'green'),
  sm: button('steam', 'Steam', 'steam-logo', 'plain', { hold: 'Big Picture' }),
  fi: button('files', 'Explorer', 'folder'),
  ca: button('shot', 'Screenshot', 'camera', 'plain', { hold: 'Part of the screen' }),
  lo: button('lock', 'Lock PC', 'lock'),
}

export function page(name: string, icon: string, own: Record<string, Concept>, rows: string[]): Page {
  const tiles: Record<string, Concept> = { ...usual, ...own }
  const wide = draw(rows, Object.fromEntries(Object.entries(tiles).map(([code, { id }]) => [code, id])))
  const upright = pack(wide, tall)
  if (!upright) throw new Error(`${name} doesn't fit upright`)
  return { id: name.toLowerCase(), name, icon, wide, tall: upright, tiles: Object.values(tiles).filter((t) => wide[t.id]).map((t) => structuredClone(t)) }
}

const noLogin = { sure: true, text: 'Should work without a login' }
const unsureLive = { sure: false, text: 'Who is live: not certain' }

export const pages: Page[] = [
  page('Card', 'spotify-logo', {
    no: note('Card', 'Everything in one look: cover, song and buttons. Also as a square or a strip.', [noLogin]),
    me: widget('card', 'card', 'Now playing'),
    sq: widget('card-square', 'card', 'Now playing, square'),
    mi: widget('card-strip', 'card', 'Now playing, small'),
  }, [
    'me me me me no no vo ck',
    'me me me me no no vo ze',
    'sq sq mi mi sm di fi ca',
    'sq sq lo .. .. .. .. ..',
  ]),
  page('Poster', 'spotify-logo', {
    no: note('Poster', 'The cover is the button. Tap to pause, swipe up for the next song, down for the last one.', [noLogin]),
    me: widget('poster', 'poster', 'Now playing'),
    sq: widget('poster-square', 'poster', 'Now playing, square'),
    mi: widget('poster-strip', 'poster', 'Now playing, wide'),
    on: widget('poster-one', 'poster', 'Now playing, small'),
  }, [
    'me me me no no vo sq sq',
    'me me me no no vo sq sq',
    'me me me mi mi on ze di',
    'ck ck sm fi ca lo .. ..',
  ]),
  page('Library', 'spotify-logo', {
    no: note('Library', 'Your playlists, the like button and what comes next.', [{ sure: false, text: 'Needs Premium and a one-time setup' }]),
    me: widget('library', 'library', 'Spotify'),
    mi: widget('library-strip', 'card', 'Now playing, small'),
    a: button('focus', 'Focus', 'moon', 'violet'),
    b: button('gym', 'Gym', 'heart', 'coral'),
  }, [
    'me me me me me no no vo',
    'me me me me me no no vo',
    'me me me me me mi mi ze',
    'me me me me me a b di',
    'ck ck sm fi ca lo .. ..',
  ]),
  page('Strip', 'discord-logo', {
    no: note('Strip', 'The whole call in one row. A green ring means talking.', [{ sure: true, text: 'Likely: who is there, your mute' }, unsureLive]),
    me: widget('strip', 'strip', 'Voice call'),
    sq: widget('card', 'card', 'Now playing'),
    mi: widget('strip-small', 'small', 'Voice call, small'),
  }, [
    'me me me me me me no no',
    'sq sq sq sq vo ze no no',
    'sq sq sq sq vo sp mi mi',
    'ck ck sm fi ca lo .. ..',
  ]),
  page('List', 'discord-logo', {
    no: note('List', 'Everybody with a name. Tap somebody to change how loud they are.', [{ sure: true, text: 'Likely: who is there, your mute' }, unsureLive]),
    me: widget('list', 'list', 'Voice call'),
    sq: widget('list-square', 'square', 'Voice call, square'),
    mi: widget('card-strip', 'card', 'Now playing, small'),
  }, [
    'me me me no no vo ck ck',
    'me me me no no vo ze sp',
    'me me me sq sq mi mi sm',
    'me me me sq sq fi ca lo',
  ]),
  page('Stage', 'discord-logo', {
    no: note('Stage', 'Like the call in Discord. Whoever streams gets the largest place.', [{ sure: true, text: 'Likely: who is there, your mute' }, { sure: false, text: 'Live: not certain. The stream itself stays on the PC' }]),
    me: widget('stage', 'stage', 'Voice call'),
    mi: widget('stage-small', 'live', 'Live now'),
    sq: widget('card-strip', 'card', 'Now playing, small'),
  }, [
    'me me me me me no no vo',
    'me me me me me no no vo',
    'me me me me me mi mi ze',
    'me me me me me sq sq sp',
    'ck ck sm fi ca lo .. ..',
  ]),
]

export const actionsOf = (pages: Page[]): Record<string, Action> => Object.fromEntries(
  pages.flatMap((p) => p.tiles).flatMap((t) => Object.values(t.does)).map((id) => [id, { name: id }]),
)
