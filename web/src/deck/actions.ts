// What a tile can do, in the words of the saved deck. Matches `src/actions.rs`.

export type Content =
  | { do: 'open'; target: string; arguments?: string }
  | { do: 'switch'; program: string; open?: string }
  | { do: 'keys'; keys: string }
  | { do: 'text'; text: string }
  | { do: 'wait'; ms: number }
  | { do: 'macro'; steps: Content[] }
  | { do: 'system'; what: string }

/** The iPad knows only the name, unless it may edit. */
export type Action = { name: string; /** Ask before doing it */ confirm?: boolean } & (Content | { do?: undefined })

/** What the editor offers. Some are the same kind of action, but are chosen in another way. */
export type Deed = 'program' | 'website' | 'file' | 'keys' | 'text' | 'system' | 'macro' | 'wait'

export const deeds: Record<Deed, { name: string; icon: string }> = {
  program: { name: 'Open a program', icon: 'app-window' },
  website: { name: 'Open a website', icon: 'globe' },
  file: { name: 'Open a file or folder', icon: 'folder-open' },
  keys: { name: 'Press a shortcut', icon: 'keyboard' },
  text: { name: 'Type a text', icon: 'text-t' },
  system: { name: 'Control the PC', icon: 'desktop-tower' },
  macro: { name: 'Several things in a row', icon: 'list-numbers' },
  wait: { name: 'Wait', icon: 'hourglass' },
}

export const systems: { what: string; name: string; label: string; icon: string }[] = [
  { what: 'volume-up', name: 'Turn the volume up', label: 'Louder', icon: 'speaker-high' },
  { what: 'volume-down', name: 'Turn the volume down', label: 'Quieter', icon: 'speaker-low' },
  { what: 'mute', name: 'Mute or unmute', label: 'Mute', icon: 'speaker-slash' },
  { what: 'screenshot', name: 'Take a screenshot', label: 'Screenshot', icon: 'camera' },
  { what: 'show-desktop', name: 'Show the desktop', label: 'Desktop', icon: 'desktop' },
  { what: 'lock', name: 'Lock the PC', label: 'Lock PC', icon: 'lock' },
  { what: 'sleep', name: 'Put the PC to sleep', label: 'Sleep', icon: 'moon' },
  { what: 'restart', name: 'Restart the PC', label: 'Restart', icon: 'arrow-clockwise' },
  { what: 'shut-down', name: 'Shut down the PC', label: 'Shut down', icon: 'power' },
]

/** The PC asks for a yes too. This one is for showing the question. */
export const needsYes = (c: Content) => c.do === 'system' && (c.what === 'restart' || c.what === 'shut-down')

/** Programs from the Start menu open through this folder of Windows. */
export const menu = 'shell:AppsFolder\\'

export function deedOf(c: Content): Deed {
  switch (c.do) {
    case 'switch': return 'program'
    case 'open': return c.target.startsWith(menu) ? 'program' : /^https?:/i.test(c.target) ? 'website' : 'file'
    default: return c.do
  }
}

/** The PC refuses names that are longer. */
export const clip = (text: string, most = 40) => {
  const letters = [...text.replace(/\s+/g, ' ').trim()]
  return letters.length > most ? `${letters.slice(0, most - 1).join('').trim()}…` : letters.join('')
}

const last = (path: string) => path.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1) || path
const system = (what: string) => systems.find((s) => s.what === what)

/** How a new tile with this action looks, until the owner changes it. `program` is its name in the Start menu. */
export function suggest(c: Content, program?: string): { name: string; label: string; icon: string } {
  const made = (name: string, label: string, icon: string) => ({ name: clip(name), label: clip(label, 24), icon })
  switch (deedOf(c)) {
    case 'program': {
      const name = program ?? last(c.do === 'switch' ? c.program.replace(/\.exe$/i, '') : (c as { target: string }).target)
      return made(c.do === 'switch' ? `Go to ${name}` : `Open ${name}`, name, 'app-window')
    }
    case 'website': {
      const host = (c as { target: string }).target.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0]!
      const word = host.split('.')[0]!
      return made(`Open ${host}`, word.charAt(0).toUpperCase() + word.slice(1), 'globe')
    }
    case 'file': {
      const name = last((c as { target: string }).target.replace(/^shell:/i, ''))
      return made(`Open ${name}`, name, /\.\w{1,5}$/.test(name) ? 'file' : 'folder')
    }
    case 'keys': return made(`Press ${(c as { keys: string }).keys}`, (c as { keys: string }).keys, 'keyboard')
    case 'text': return made('Type a text', (c as { text: string }).text, 'text-t')
    case 'wait': return made(`Wait ${(c as { ms: number }).ms / 1000} s`, 'Wait', 'hourglass')
    case 'macro': {
      const { steps } = c as { steps: Content[] }
      return made(steps.length === 1 ? suggest(steps[0]!).name : `${steps.length} things in a row`, 'Macro', 'list-numbers')
    }
    case 'system': {
      const known = system((c as { what: string }).what)
      return made(known?.name ?? 'Control the PC', known?.label ?? 'PC', known?.icon ?? 'desktop-tower')
    }
  }
}

/** Shows letters that are made to mislead, such as those that turn the direction of the text around. */
const plain = (text: string) =>
  text.replace(/\r?\n/g, ' ↵ ').replace(/[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029]/gu, (c) => `[U+${c.codePointAt(0)!.toString(16).toUpperCase().padStart(4, '0')}]`)

/** Exactly what happens, one line for each step. Never uses a name from the file, because that could say anything. */
export function explain(c: Content): string[] {
  switch (c.do) {
    case 'open': return [`Opens ${plain(c.target)}${c.arguments ? ` with “${plain(c.arguments)}”` : ''}`]
    case 'switch': return [`Goes to the window of ${plain(c.program)}${c.open ? `, or opens ${plain(c.open)}` : ''}`]
    case 'keys': return [`Presses ${plain(c.keys)}`]
    case 'text': return [`Types “${plain(c.text)}”`]
    case 'wait': return [`Waits ${c.ms / 1000} s`]
    case 'system': return [system(c.what)?.name ?? plain(c.what)]
    case 'macro': return c.steps.flatMap(explain)
  }
}

// ---- shortcuts

export const modifiers = ['Ctrl', 'Shift', 'Alt', 'Win'] as const

const range = (from: number, to: number, name: (n: number) => string) => Array.from({ length: to - from + 1 }, (_, i) => name(from + i))
/** Every key that the PC knows by name, for choosing one without a keyboard. Matches `src/keys.rs`. */
export const keyGroups: [string, string[]][] = [
  ['Letters', range(65, 90, (n) => String.fromCharCode(n))],
  ['Digits', range(0, 9, String)],
  ['Signs', ['.', ',', ';', ':', '-', '_', 'Plus', '=', '/', '*', '?', '!', '<', '>', '#', '(', ')', '[', ']']],
  ['Keys', ['Enter', 'Tab', 'Esc', 'Space', 'Backspace', 'Delete', 'Insert', 'PrintScreen', 'Pause', 'Menu', 'CapsLock']],
  ['Moving', ['Left', 'Right', 'Up', 'Down', 'Home', 'End', 'PageUp', 'PageDown']],
  ['Music', ['PlayPause', 'NextTrack', 'PreviousTrack', 'StopMedia']],
  ['F keys', range(1, 24, (n) => `F${n}`)],
  ['Number pad', [...range(0, 9, (n) => `Num${n}`), 'NumPlus', 'NumMinus', 'NumMultiply', 'NumDivide', 'NumDecimal']],
]

export function splitKeys(keys: string) {
  const parts = keys.split('+').map((k) => k.trim()).filter(Boolean)
  const is = (m: string) => parts.some((p) => p.toLowerCase() === m.toLowerCase())
  const key = parts.filter((p) => !modifiers.some((m) => m.toLowerCase() === p.toLowerCase())).join('+')
  const known = keyGroups.flatMap(([, all]) => all).find((k) => k.toLowerCase() === key.toLowerCase())
  return { held: modifiers.filter(is), key: known ?? key }
}

export const joinKeys = (held: readonly string[], key: string) => [...modifiers.filter((m) => held.includes(m)), ...(key ? [key] : [])].join('+')
