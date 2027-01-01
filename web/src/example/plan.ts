// The example pages. An action's ID is simply what it would do, in words. “flip mic” switches that tile on or off.
import { type Action, type Page, type Tile, type Tone, tall } from '../deck/deck.svelte.ts'
import { type Layout, pack } from '../deck/layout.ts'
import type { Gauge } from './pretend.svelte.ts'

export interface Example extends Tile { gauge?: Gauge }

/** Always fails, to show what a failure looks like. */
export const failing = { action: 'Back up', reason: 'No drive found' }

const button = (id: string, label: string, icon: string, tone: Tone, tap: string, more: Partial<Example> = {}): Example =>
  ({ id, kind: 'button', label, icon, tone, ...more, does: { tap, ...more.does } })

const catalog: Example[] = [
  button('discord', 'Discord', 'discord-logo', 'blue', 'Open Discord', { does: { hold: 'Restart Discord', up: 'Mute in Discord', down: 'Deafen in Discord' } }),
  button('steam', 'Steam', 'steam-logo', 'plain', 'Open Steam'),
  button('spotify', 'Spotify', 'spotify-logo', 'green', 'Open Spotify', { does: { up: 'Next song', down: 'Previous song' } }),
  button('firefox', 'Browser', 'globe', 'plain', 'Open browser', { does: { hold: 'Private window' } }),
  button('files', 'Downloads', 'folder', 'plain', 'Open Downloads'),
  button('terminal', 'Terminal', 'terminal-window', 'plain', 'Open Terminal'),
  button('screenshot', 'Screenshot', 'camera', 'plain', 'Take screenshot', { does: { hold: 'Record screen' } }),
  button('copy', 'Copy', 'copy', 'plain', 'Copy'),
  button('paste', 'Paste', 'clipboard', 'plain', 'Paste'),
  button('desktop', 'Desktop', 'desktop', 'plain', 'Show desktop'),
  button('lock', 'Lock PC', 'lock', 'plain', 'Lock PC'),
  button('clip', 'Save clip', 'film-strip', 'coral', 'Save last 30 s', { does: { hold: 'Save last 2 min' } }),
  button('backup', 'Backup', 'hard-drives', 'plain', 'Back up'),
  button('buy', 'Buy rifle', 'crosshair', 'plain', 'Buy rifle', { does: { up: 'Buy armour', down: 'Buy grenades' } }),
  button('timer', 'Bomb timer', 'timer', 'pink', 'Start timer'),
  { id: 'mic', kind: 'toggle', label: 'Mic', icon: 'microphone', tone: 'pink', does: { tap: 'flip mic' } },
  { id: 'quiet', kind: 'toggle', label: 'Quiet', icon: 'moon', tone: 'violet', does: { tap: 'flip quiet' } },
  { id: 'light', kind: 'dial', label: 'Desk light', icon: 'lightbulb', tone: 'coral', does: { tap: 'flip light' } },
  { id: 'volume', kind: 'slider', label: 'Volume', icon: 'speaker-high', tone: 'teal', does: { tap: 'flip volume' } },
  { id: 'cpu', kind: 'stat', label: 'CPU', icon: 'cpu', tone: 'blue', gauge: 'cpu', does: {} },
  { id: 'gpu', kind: 'stat', label: 'GPU', icon: 'graphics-card', tone: 'green', gauge: 'gpu', does: {} },
  { id: 'temperature', kind: 'stat', label: 'GPU temp', icon: 'thermometer', tone: 'coral', gauge: 'temperature', does: {} },
  { id: 'frames', kind: 'stat', label: 'Frames', icon: 'chart-line', tone: 'green', gauge: 'frames', does: {} },
  { id: 'media', kind: 'media', label: 'Now playing', icon: 'music-notes', tone: 'plain', does: {} },
  { id: 'clock', kind: 'clock', label: 'Clock', icon: 'clock', tone: 'plain', does: {} },
  { id: 'game', kind: 'channel', label: 'Game', icon: 'game-controller', tone: 'coral', does: { tap: 'flip game' } },
  { id: 'chat', kind: 'channel', label: 'Chat', icon: 'chat-circle', tone: 'blue', does: { tap: 'flip chat' } },
  {
    id: 'games', kind: 'folder', label: 'Games', icon: 'game-controller', tone: 'violet', does: {},
    inside: [
      button('g1', 'Counter-Strike', 'crosshair', 'coral', 'Start game'),
      button('g2', 'Space sim', 'rocket', 'blue', 'Start game'),
      button('g3', 'Racing', 'flag-checkered', 'plain', 'Start game'),
      button('g4', 'Co-op', 'users', 'green', 'Start game'),
      button('g5', 'Puzzle', 'puzzle-piece', 'plain', 'Start game'),
      button('g6', 'Steam', 'steam-logo', 'plain', 'Open Steam'),
    ],
  },
]

/** One page from a drawing: every letter pair is a tile's code, and a tile covers all the cells with its code. */
function draw(rows: string[], codes: Record<string, string>): Layout {
  const layout: Layout = {}
  for (const [y, row] of rows.entries()) {
    for (const [x, code] of row.trim().split(/\s+/).entries()) {
      const id = codes[code]
      if (!id) continue
      const spot = (layout[id] ??= { x, y, w: 1, h: 1 })
      spot.w = Math.max(spot.w, x - spot.x + 1)
      spot.h = Math.max(spot.h, y - spot.y + 1)
    }
  }
  return layout
}

const codes = {
  me: 'media', ck: 'clock', vo: 'volume', gp: 'gpu', cp: 'cpu', te: 'temperature', fr: 'frames', li: 'light', mi: 'mic', qu: 'quiet',
  gm: 'game', ct: 'chat', ga: 'games', di: 'discord', st: 'steam', sp: 'spotify', fi: 'firefox', fl: 'files', tr: 'terminal',
  sc: 'screenshot', co: 'copy', pa: 'paste', de: 'desktop', lo: 'lock', cl: 'clip', ba: 'backup', bu: 'buy', ti: 'timer',
}

const page = (name: string, icon: string, rows: string[]): Page => {
  const sideways = draw(rows, codes)
  const tiles = Object.keys(sideways).map((id) => structuredClone(catalog.find((t) => t.id === id)!))
  return { id: name.toLowerCase(), name, icon, tiles, wide: sideways, tall: pack(sideways, tall) ?? {} }
}

/** Each page keeps some empty places: to hold for edit mode, and to let tiles grow. */
export const pages: Page[] = [
  page('Desk', 'squares-four', [
    'ck ck me me me vo gp gp',
    'di fi me me me vo cp cp',
    'st sp fl tr sc mi li li',
    'ga ga cl cl ba qu li li',
    'ga ga de lo .. .. .. ..',
  ]),
  page('Game', 'game-controller', [
    'cl cl fr fr te te gm ct',
    'cl cl fr fr cp cp gm ct',
    'bu ti li li me me gm ct',
    'mi qu li li me me .. ..',
    'di sp sc ba me me .. ..',
  ]),
]

export const actions: Record<string, Action> = Object.fromEntries(
  catalog.flatMap((t) => [t, ...(t.inside ?? [])]).flatMap((t) => Object.values(t.does)).map((id) => [id, { name: id.startsWith('flip ') ? 'On or off' : id }]),
)
