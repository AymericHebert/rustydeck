// Ready-made pages to start from. They use only what every Windows 11 PC understands.
import { type Action, type Content, needsYes, suggest } from './actions.ts'
import { type Gesture, newId, type Page, type Tile, type Tone, tall } from './deck.svelte.ts'
import { draw, pack } from './layout.ts'

type Does = Partial<Record<Gesture, Content>>
interface Plan { label: string; icon: string; tone?: Tone; kind?: Tile['kind']; does: Does }
interface Template { name: string; icon: string; about: string; rows: string[]; tiles: Record<string, Plan> }

const keys = (keys: string): Content => ({ do: 'keys', keys })
const system = (what: string): Content => ({ do: 'system', what })
const key = (label: string, icon: string, shortcut: string, tone: Tone = 'plain'): Plan => ({ label, icon, tone, does: { tap: keys(shortcut) } })

export const templates: Template[] = [
  { name: 'Empty', icon: 'plus-square', about: 'Nothing yet', rows: [], tiles: {} },
  {
    name: 'Music',
    icon: 'music-notes',
    about: 'Play, skip and volume',
    rows: [
      'pr pl pl ne vo mu .. ..',
      '.. pl pl .. vo st .. ..',
    ],
    tiles: {
      pr: key('Previous', 'skip-back', 'PreviousTrack'),
      pl: key('Play or pause', 'play-pause', 'PlayPause', 'violet'),
      ne: key('Next', 'skip-forward', 'NextTrack'),
      vo: { kind: 'slider', label: 'Volume', icon: 'speaker-high', tone: 'teal', does: { tap: system('mute') } },
      mu: { kind: 'toggle', label: 'Sound', icon: 'speaker-high', tone: 'teal', does: { tap: system('mute') } },
      st: key('Stop', 'stop', 'StopMedia'),
    },
  },
  {
    name: 'Windows',
    icon: 'app-window',
    about: 'Arrange windows, lock and screenshots',
    rows: [
      'al al le ri de sc .. ..',
      'al al ne cl pa lo .. ..',
      'la ra mo ex se em .. ..',
    ],
    tiles: {
      al: key('All windows', 'cards', 'Win+Tab', 'violet'),
      le: key('Window left', 'arrow-square-left', 'Win+Left', 'violet'),
      ri: key('Window right', 'arrow-square-right', 'Win+Right', 'violet'),
      de: { label: 'Desktop', icon: 'desktop', does: { tap: system('show-desktop') } },
      sc: { label: 'Screenshot', icon: 'camera', does: { tap: system('screenshot'), hold: keys('Win+Shift+S') } },
      ne: key('Next window', 'arrow-right', 'Alt+Tab'),
      cl: key('Close window', 'x-square', 'Alt+F4', 'pink'),
      pa: key('Clipboard', 'clipboard', 'Win+V'),
      lo: { label: 'Lock PC', icon: 'lock', does: { tap: system('lock') } },
      la: key('Desktop left', 'arrow-line-left', 'Ctrl+Win+Left'),
      ra: key('Desktop right', 'arrow-line-right', 'Ctrl+Win+Right'),
      mo: key('Other screen', 'monitor-play', 'Win+Shift+Right'),
      ex: key('Explorer', 'folder', 'Win+E'),
      se: key('Settings', 'gear', 'Win+I'),
      em: key('Emoji', 'mask-happy', 'Win+.'),
    },
  },
  {
    name: 'Browser',
    icon: 'globe',
    about: 'Tabs, search and zoom',
    rows: [
      'nt nt ba fo re ad .. ..',
      'nt nt ct rt fi pr .. ..',
      'pt xt zi zo fu .. .. ..',
    ],
    tiles: {
      nt: key('New tab', 'plus-square', 'Ctrl+T', 'green'),
      ba: key('Back', 'arrow-left', 'Alt+Left'),
      fo: key('Forward', 'arrow-right', 'Alt+Right'),
      re: key('Reload', 'arrow-clockwise', 'F5'),
      ad: key('Address', 'link', 'Ctrl+L', 'blue'),
      ct: key('Close tab', 'x-square', 'Ctrl+W', 'pink'),
      rt: key('Reopen tab', 'arrow-counter-clockwise', 'Ctrl+Shift+T'),
      fi: key('Find', 'magnifying-glass', 'Ctrl+F'),
      pr: key('Print', 'printer', 'Ctrl+P'),
      pt: key('Previous tab', 'caret-left', 'Ctrl+Shift+Tab'),
      xt: key('Next tab', 'caret-right', 'Ctrl+Tab'),
      zi: key('Larger', 'magnifying-glass-plus', 'Ctrl+Plus'),
      zo: key('Smaller', 'magnifying-glass-minus', 'Ctrl+-'),
      fu: key('Full screen', 'arrows-out', 'F11'),
    },
  },
  {
    name: 'Writing',
    icon: 'note-pencil',
    about: 'Copy, paste, undo and save',
    rows: [
      'co co pa pa un re .. ..',
      'co co pa pa cu al .. ..',
      'sa fi bo it pr .. .. ..',
    ],
    tiles: {
      co: key('Copy', 'copy', 'Ctrl+C', 'coral'),
      pa: { ...key('Paste', 'clipboard', 'Ctrl+V', 'coral'), does: { tap: keys('Ctrl+V'), hold: keys('Win+V') } },
      un: key('Undo', 'arrow-u-up-left', 'Ctrl+Z'),
      re: key('Redo', 'arrow-u-up-right', 'Ctrl+Y'),
      cu: key('Cut', 'scissors', 'Ctrl+X'),
      al: key('Select all', 'selection-all', 'Ctrl+A'),
      sa: key('Save', 'floppy-disk', 'Ctrl+S', 'blue'),
      fi: key('Find', 'magnifying-glass', 'Ctrl+F'),
      bo: key('Bold', 'text-b', 'Ctrl+B'),
      it: key('Italic', 'text-italic', 'Ctrl+I'),
      pr: key('Print', 'printer', 'Ctrl+P'),
    },
  },
  {
    name: 'Number pad',
    icon: 'numpad',
    about: 'Digits and sums',
    rows: [
      '.. .. n7 n8 n9 di .. ..',
      '.. .. n4 n5 n6 mu .. ..',
      '.. .. n1 n2 n3 mi .. ..',
      '.. .. n0 n0 de pl .. ..',
      '.. .. ba ba en en .. ..',
    ],
    tiles: {
      ...Object.fromEntries(
        ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'].map((word, n) => [`n${n}`, key(String(n), `number-${word}`, `Num${n}`)]),
      ),
      di: key('Divide', 'divide', 'NumDivide', 'blue'),
      mu: key('Times', 'x', 'NumMultiply', 'blue'),
      mi: key('Minus', 'minus', 'NumMinus', 'blue'),
      pl: key('Plus', 'plus', 'NumPlus', 'blue'),
      de: key('Decimal', 'dot-outline', 'NumDecimal'),
      ba: key('Backspace', 'caret-left', 'Backspace', 'pink'),
      en: key('Enter', 'key-return', 'Enter', 'green'),
    },
  },
]

export function build({ name, icon, rows, tiles }: Template): { page: Page; actions: Record<string, Action> } {
  const actions: Record<string, Action> = {}
  const add = (content: Content) => {
    const id = newId()
    actions[id] = { name: suggest(content).name, confirm: needsYes(content), ...content }
    return id
  }
  const wide = draw(rows, Object.fromEntries(Object.keys(tiles).map((id) => [id, id])))
  const made = Object.entries(tiles).map(([id, { kind = 'button', label, icon, tone = 'plain', does }]): Tile => ({
    id, kind, label, icon, tone,
    does: Object.fromEntries(Object.entries(does).map(([gesture, content]) => [gesture, add(content)])),
  }))
  return { page: { id: newId(), name: name === 'Empty' ? 'New page' : name, icon: name === 'Empty' ? 'star' : icon, tiles: made, wide, tall: pack(wide, tall)! }, actions }
}
