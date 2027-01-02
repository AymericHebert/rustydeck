// The pages to choose from: two arrangements of the mixer, single channels among ordinary tiles, and what stands there when rustymix isn't.
import type { Action } from '../deck/actions.ts'
import { type Page, type Tile, type Tone, tall, wide as whole } from '../deck/deck.svelte.ts'
import { draw, pack } from '../deck/layout.ts'

export interface Concept extends Omit<Tile, 'look'> { design?: string; of?: string }

const button = (id: string, label: string, icon: string, tone: Tone = 'plain'): Concept => ({ id, kind: 'button', label, icon, tone, does: { tap: `Open ${label}` } })
const widget = (design: string, of: string, label: string): Concept => ({ id: `${design}-${of}`, kind: 'media', design, of, label, icon: '', tone: 'plain', does: {} })

/** A mixer fills its page. */
function mixer(name: string, look: string): Page {
  const tile = widget('mixer', look, 'Mixer')
  return {
    id: look, name, icon: 'sliders-horizontal', tiles: [tile],
    wide: { [tile.id]: { x: 0, y: 0, w: whole.cols, h: whole.rows } },
    tall: { [tile.id]: { x: 0, y: 0, w: tall.cols, h: tall.rows } },
  }
}

function page(name: string, icon: string, tiles: Record<string, Concept>, rows: string[], below?: string[]): Page {
  const codes = Object.fromEntries(Object.entries(tiles).map(([code, { id }]) => [code, id]))
  const wide = draw(rows, codes)
  const upright = below ? draw(below, codes) : pack(wide, tall)
  if (!upright) throw new Error(`${name} doesn't fit upright`)
  return { id: name.toLowerCase(), name, icon, wide, tall: upright, tiles: Object.values(tiles) }
}

export const pages: Page[] = [
  mixer('A: apps below', 'below'),
  mixer('B: apps beside', 'beside'),
  page('Single tiles', 'game-controller', {
    ga: widget('single', 'game', 'Game'),
    ch: widget('single', 'chat', 'Chat'),
    mi: widget('single', 'mic', 'Mic'),
    ma: widget('single', 'master', 'Master'),
    me: { id: 'song', kind: 'media', label: 'Now playing', icon: 'music-notes', tone: 'plain', does: {} },
    ck: { id: 'clock', kind: 'clock', label: 'Clock', icon: 'clock', tone: 'plain', does: {} },
    di: button('discord', 'Discord', 'discord-logo', 'blue'),
    st: button('steam', 'Steam', 'steam-logo'),
    sp: button('spotify', 'Spotify', 'spotify-logo', 'green'),
    fi: button('files', 'Explorer', 'folder'),
    sc: button('shot', 'Screenshot', 'camera'),
    lo: button('lock', 'Lock PC', 'lock'),
  }, ['ga ch mi ma me me me me', 'ga ch mi ma me me me me', 'di di st sp fi sc ck ck', 'di di lo .. .. .. ck ck']),
  page('If closed', 'power', {
    cl: widget('why', 'closed', 'Closed'),
    ol: widget('why', 'old', 'Too old'),
    of: widget('why', 'off', 'Turned off'),
  }, ['cl cl cl cl ol ol ol ol', 'cl cl cl cl ol ol ol ol', 'cl cl cl cl of of of of', 'cl cl cl cl of of of of'],
    ['cl cl cl cl cl cl', 'cl cl cl cl cl cl', 'cl cl cl cl cl cl', 'ol ol ol of of of', 'ol ol ol of of of']),
]

export const actions: Record<string, Action> = Object.fromEntries(
  pages.flatMap((p) => p.tiles).flatMap((t) => Object.values(t.does)).map((id) => [id, { name: id }]),
)
