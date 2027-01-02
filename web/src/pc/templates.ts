// Ready-made pages to start from. The first two use the owner's own programs. The others use only what every Windows 11 PC understands.
import { type Action, type Content, menu, needsYes, suggest } from '../deck/actions.ts'
import { type Background, type Gesture, newId, type Page, type Tile, type Tone, tall } from '../deck/deck.svelte.ts'
import { allGauges, type Gauge, gauges, type Look, title } from '../deck/gauges.ts'
import { draw, pack } from '../deck/layout.ts'
import type { Tools } from '../deck/tools.svelte.ts'
import { forTile, shrink } from './pictures.ts'

/** How to find a program in the Start menu, and its window. Discord's entry there starts another program first. */
const programs = {
  zen: { name: 'Zen Browser', is: /^zen\b/i, window: 'zen.exe' },
  spotify: { name: 'Spotify', is: /^spotify\b/i, window: 'Spotify.exe' },
  discord: { name: 'Discord', is: /^discord$/i, window: 'Discord.exe' },
  steam: { name: 'Steam', is: /^steam$/i, window: 'steam.exe' },
  battlenet: { name: 'Battle.net', is: /^battle\.net\b/i, window: 'Battle.net.exe' },
}
type App = keyof typeof programs
/** What this PC has: the ID in its Start menu, and the picture of the icon if there is one */
export type Found = Partial<Record<App, { id: string; picture?: string }>>

type Does = Partial<Record<Gesture, Content>>
interface Plan {
  label: string
  icon: string
  tone?: Tone
  background?: Background
  kind?: Tile['kind']
  /** Without those that this PC doesn't tell, and left out if none are left */
  gauges?: Gauge[]
  look?: Look
  does?: Does
  /** Left out if this PC doesn't have it */
  needs?: App
  /** The same, and the tile shows its icon */
  app?: App
  inside?: Plan[]
}
export interface Template {
  name: string
  icon: string
  about: string
  rows: string[]
  tiles: Record<string, Plan>
  /** rustymix's mixer, which needs no tiles */
  mixer?: boolean
  /** Made for everything the owner does, and not for one thing */
  whole?: boolean
  /** What has to be done once in Discord or Windows */
  once?: string[]
}

const keys = (keys: string): Content => ({ do: 'keys', keys })
const system = (what: string): Content => ({ do: 'system', what })
const key = (label: string, icon: string, shortcut: string, tone: Tone = 'plain'): Plan => ({ label, icon, tone, does: { tap: keys(shortcut) } })

// `app:` stands for the ID of the program on this PC, which `build` fills in
const go = (app: App): Content => ({ do: 'switch', program: programs[app].window, open: `app:${app}` })
const open = (target: string): Content => ({ do: 'open', target })
const inZen = (shortcut: string): Content => ({ do: 'macro', steps: [go('zen'), keys(shortcut)] })
const volume: Plan = { kind: 'slider', label: 'Volume', icon: 'speaker-high', tone: 'teal', does: { tap: system('mute') } }

const stat = (look: Look, ...shown: Gauge[]): Plan => ({ kind: 'stat', look, gauges: shown, label: title(shown, look), icon: gauges[shown[0]!].icon, tone: gauges[shown[0]!].tone })

/** Keys that no game and no keyboard uses. Discord has to be told once. */
const muteKey = 'F13'
const deafenKey = 'F14'
const mic: Plan = { ...key('Mute mic', 'microphone-slash', muteKey, 'coral'), needs: 'discord' }
const deafen: Plan = { ...key('Deafen', 'headphones', deafenKey, 'coral'), needs: 'discord' }
const discordKeys = [
  'On the PC, open Discord. Click the gear (User Settings) next to your name, then Keybinds.',
  'Press “Add a Keybind”. Under Action, choose “Toggle Mute”. Click Record Keybind, then tap “Mute mic” on the iPad.',
  'Press “Add a Keybind” again. Choose “Toggle Deafen”, click Record Keybind, then tap “Deafen” on the iPad.',
  'Close that page with Esc. The keys do nothing while it is open.',
]

export const templates: Template[] = [
  {
    name: 'Desktop Deck',
    icon: 'desktop',
    about: 'Zen, Spotify, Discord, windows, two screens and tools',
    whole: true,
    once: discordKeys,
    rows: [
      'ze ze nt nt sp sp ex ca',
      'ze ze ct rt sp sp cb sc',
      'di di mi de pr pl ne vo',
      'le ri ma ot aw cw sd vo',
      'dl dr nd .. .. .. to po',
    ],
    tiles: {
      ze: { label: 'Zen', icon: 'globe', app: 'zen', does: { tap: go('zen') } },
      nt: { label: 'New tab', icon: 'plus-square', tone: 'green', background: 'colour', needs: 'zen', does: { tap: inZen('Ctrl+T') } },
      ct: { label: 'Close tab', icon: 'x-square', needs: 'zen', does: { tap: inZen('Ctrl+W') } },
      rt: { label: 'Reopen tab', icon: 'arrow-counter-clockwise', needs: 'zen', does: { tap: inZen('Ctrl+Shift+T') } },
      sp: { label: 'Spotify', icon: 'spotify-logo', app: 'spotify', does: { tap: go('spotify') } },
      pr: key('Previous', 'skip-back', 'PreviousTrack'),
      pl: key('Play or pause', 'play-pause', 'PlayPause', 'violet'),
      ne: key('Next', 'skip-forward', 'NextTrack'),
      vo: volume,
      di: { label: 'Discord', icon: 'discord-logo', app: 'discord', does: { tap: go('discord') } },
      mi: mic,
      de: deafen,
      le: key('Window left', 'arrow-square-left', 'Win+Left', 'blue'),
      ri: key('Window right', 'arrow-square-right', 'Win+Right', 'blue'),
      ma: { ...key('Full window', 'arrows-out', 'Win+Up', 'blue'), does: { tap: keys('Win+Up'), down: keys('Win+Down') } },
      ot: key('Other screen', 'monitor-play', 'Win+Shift+Right', 'blue'),
      aw: key('All windows', 'cards', 'Win+Tab', 'blue'),
      cw: key('Close window', 'x-square', 'Alt+F4', 'pink'),
      sd: { label: 'Desktop', icon: 'desktop', does: { tap: system('show-desktop') } },
      dl: key('Desktop left', 'arrow-line-left', 'Ctrl+Win+Left'),
      dr: key('Desktop right', 'arrow-line-right', 'Ctrl+Win+Right'),
      nd: { ...key('New desktop', 'plus', 'Ctrl+Win+D'), does: { tap: keys('Ctrl+Win+D'), hold: keys('Ctrl+Win+F4') } },
      ex: key('Explorer', 'folder', 'Win+E'),
      ca: { label: 'Calculator', icon: 'calculator', does: { tap: open('calc.exe') } },
      cb: key('Clipboard', 'clipboard', 'Win+V'),
      sc: { label: 'Screenshot', icon: 'camera', does: { tap: system('screenshot'), hold: keys('Win+Shift+S') } },
      to: {
        kind: 'folder', label: 'Tools', icon: 'squares-four',
        inside: [
          { label: 'Notepad', icon: 'notepad', does: { tap: open('notepad.exe') } },
          { label: 'Terminal', icon: 'terminal-window', does: { tap: open('wt.exe') } },
          key('Task Manager', 'pulse', 'Ctrl+Shift+Esc'),
          key('Settings', 'gear', 'Win+I'),
          { label: 'Sound settings', icon: 'speaker-high', does: { tap: open('ms-settings:sound') } },
          { label: 'Downloads', icon: 'download-simple', does: { tap: open('shell:Downloads') } },
          key('Emoji', 'mask-happy', 'Win+.'),
          key('Search', 'magnifying-glass', 'Win+S'),
          key('Run', 'play', 'Win+R'),
        ],
      },
      po: {
        kind: 'folder', label: 'Power', icon: 'power',
        inside: (['lock', 'sleep', 'restart', 'shut-down'] as const).map((what) => ({ ...suggest(system(what)), does: { tap: system(what) } })),
      },
    },
  },
  {
    name: 'Gaming Deck',
    icon: 'game-controller',
    about: 'Steam, Battle.net, Discord voice, clips and sound',
    whole: true,
    once: [
      ...discordKeys,
      'For “Save last 30 s”: on the PC, open Settings, then Gaming, then Captures, and turn on “Record what happened”. It is off at first, because it can make games a little slower.',
    ],
    rows: [
      'mi mi de de sv sv ck ck',
      'mi mi de de sv sv re sc',
      'st st bn bn di di go go',
      'st st bn bn pr pl ne vo',
      'at sd to cg .. .. .. vo',
    ],
    tiles: {
      mi: { ...mic, background: 'colour' },
      de: { ...deafen, tone: 'violet', background: 'colour' },
      sv: { ...key('Save last 30 s', 'film-strip', 'Win+Alt+G', 'green'), background: 'colour' },
      ck: { kind: 'clock', label: 'Clock', icon: 'clock' },
      re: key('Record', 'record', 'Win+Alt+R', 'pink'),
      sc: key('Screenshot', 'camera', 'Win+Alt+PrintScreen'),
      st: { label: 'Steam', icon: 'steam-logo', app: 'steam', does: { tap: open('steam://open/games'), hold: open('steam://open/bigpicture'), up: open('steam://open/friends'), down: open('steam://open/downloads') } },
      bn: { label: 'Battle.net', icon: 'game-controller', app: 'battlenet', does: { tap: open('app:battlenet') } },
      di: { label: 'Discord', icon: 'discord-logo', app: 'discord', does: { tap: go('discord') } },
      go: { label: 'Game on', icon: 'rocket', tone: 'blue', needs: 'steam', does: { tap: { do: 'macro', steps: [open('app:discord'), { do: 'wait', ms: 1000 }, open('steam://open/games')] } } },
      pr: key('Previous', 'skip-back', 'PreviousTrack'),
      pl: key('Play or pause', 'play-pause', 'PlayPause', 'violet'),
      ne: key('Next', 'skip-forward', 'NextTrack'),
      vo: volume,
      at: key('Last window', 'cards', 'Alt+Tab'),
      sd: { label: 'Desktop', icon: 'desktop', does: { tap: system('show-desktop') } },
      to: {
        kind: 'folder', label: 'More', icon: 'squares-four',
        inside: [
          key('Game Bar', 'squares-four', 'Win+G'),
          key('Recording mic', 'microphone', 'Win+Alt+M'),
          key('Task Manager', 'pulse', 'Ctrl+Shift+Esc'),
          { label: 'Sound settings', icon: 'speaker-high', does: { tap: open('ms-settings:sound') } },
          { label: 'Screen settings', icon: 'monitor-play', does: { tap: open('ms-settings:display') } },
          key('Other screen', 'arrow-line-right', 'Win+Shift+Right'),
        ],
      },
      cg: { label: 'Hold: close game', icon: 'x-square', tone: 'pink', does: { hold: keys('Alt+F4') } },
    },
  },
  { name: 'Empty', icon: 'star', about: 'Nothing yet', rows: [], tiles: {} },
  { name: 'Mixer', icon: 'sliders-horizontal', about: 'rustymix: volumes, ChatMix, headset and apps', rows: [], tiles: {}, mixer: true },
  {
    name: 'Music',
    icon: 'music-notes',
    about: 'What plays now, with its cover, and the volume',
    rows: [
      'np np np np vo mu .. ..',
      'np np np np vo st .. ..',
    ],
    tiles: {
      np: { kind: 'media', label: 'Now playing', icon: 'music-notes' },
      vo: { kind: 'slider', label: 'Volume', icon: 'speaker-high', tone: 'teal', does: { tap: system('mute') } },
      mu: { kind: 'toggle', label: 'Sound', icon: 'speaker-high', tone: 'teal', does: { tap: system('mute') } },
      st: key('Stop', 'stop', 'StopMedia'),
    },
  },
  {
    name: 'PC stats',
    icon: 'pulse',
    about: 'How busy, how warm and how full your PC is',
    rows: [
      'cp cp gp gp ri ri ri ri',
      'cp cp gp gp ri ri ri ri',
      'al al al al ne ne ne ne',
      'al al al al ne ne ne ne',
    ],
    tiles: {
      cp: stat('duo', 'cpu', 'cpu-temperature'),
      gp: stat('duo', 'gpu', 'gpu-temperature', 'gpu-memory'),
      ri: stat('rings', 'gpu', 'gpu-temperature', 'cpu', 'cpu-temperature', 'memory'),
      al: { ...stat('bars', ...allGauges), tone: 'violet' },
      ne: stat('lines', 'download', 'upload'),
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

/** Looks for the programs of this template on the PC. */
export async function look({ tiles }: Template, tools: Tools): Promise<{ found: Found; missing: string[] }> {
  const wanted = new Set(Object.values(tiles).flatMap(({ app, needs }) => app ?? needs ?? []))
  if (!wanted.size) return { found: {}, missing: [] }
  // Without the list, the page comes without these programs
  const all = await tools.programs().catch(() => [])
  const found: Found = {}
  await Promise.all([...wanted].map(async (app) => {
    const { is, window } = programs[app]
    const program = all.find((p) => is.test(p.name)) ?? all.find((p) => p.file?.toLowerCase() === window.toLowerCase())
    if (!program) return
    const picture = await tools.programPicture(program.id).then((blob) => shrink(blob, forTile)).then((blob) => tools.addPicture(blob)).catch(() => undefined)
    found[app] = { id: program.id, ...(picture && { picture }) }
  }))
  return { found, missing: [...wanted].filter((app) => !found[app]).map((app) => programs[app].name) }
}

/** With the program of this PC in place of `app:`. Nothing if it isn't there. */
function fill(content: Content, found: Found): Content | null {
  const real = (target: string) => {
    if (!target.startsWith('app:')) return target
    const id = found[target.slice(4) as App]?.id
    return id && menu + id
  }
  if (content.do === 'open') {
    const target = real(content.target)
    return target ? { ...content, target } : null
  }
  if (content.do === 'switch') {
    const open = content.open && real(content.open)
    return open ? { ...content, open } : null
  }
  if (content.do === 'macro') return { ...content, steps: content.steps.flatMap((step) => fill(step, found) ?? []) }
  return content
}

/** `without` are the stats that this PC doesn't tell. */
export function build({ name, icon, rows, tiles, mixer }: Template, found: Found = {}, without: Gauge[] = []): { page: Page; actions: Record<string, Action> } {
  const actions: Record<string, Action> = {}
  const told = (shown: Gauge[]) => shown.filter((g) => !without.includes(g))
  const here = ({ app, needs, gauges: shown }: Plan) => [app, needs].every((a) => !a || found[a]) && (!shown || told(shown).length > 0)
  const act = (content: Content, label: string): string | undefined => {
    const real = fill(content, found)
    if (!real) return
    const id = newId()
    // `steam://open/games` says enough by itself
    const plainly = real.do !== 'open' || real.target.startsWith('steam:')
    const name = real.do === 'macro' ? label : real.do === 'switch' ? suggest(real, label).name : plainly ? suggest(real).name : `Open ${label}`
    actions[id] = { name, confirm: needsYes(real), ...real }
    return id
  }
  const make = (id: string, { kind = 'button', label, icon, tone = 'plain', background, does = {}, app, inside, gauges: shown, look }: Plan): Tile => {
    const picture = app && found[app]?.picture
    return {
      id, kind, label, icon, tone,
      ...(shown && { gauges: told(shown) }),
      ...(look && look !== 'duo' && { look }),
      ...(background && { background }),
      ...(picture && { picture }),
      does: Object.fromEntries(Object.entries(does).flatMap(([gesture, content]) => {
        const action = act(content, label)
        return action ? [[gesture, action]] : []
      })),
      ...(inside && { inside: inside.filter(here).map((plan, n) => make(`${id}-${n}`, plan)) }),
    }
  }
  const kept = Object.entries(tiles).filter(([, plan]) => here(plan))
  const wide = Object.fromEntries(Object.entries(draw(rows, Object.fromEntries(Object.keys(tiles).map((id) => [id, id])))).filter(([id]) => kept.some(([k]) => k === id)))
  return {
    page: { id: newId(), name: name === 'Empty' ? 'New page' : name, icon, ...(mixer && { mixer }), tiles: kept.map(([id, plan]) => make(id, plan)), wide, tall: pack(wide, tall)! },
    actions,
  }
}
