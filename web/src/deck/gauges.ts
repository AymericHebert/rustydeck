// What a tile with a PC stat can show. Matches `Gauge` in `src/stats.rs`.
import type { Tone } from './deck.svelte.ts'

/** From how many °C a temperature is orange, and from how many it is red. Matches `Limits` in `src/deck.rs`. */
export interface Limits { cpu: [number, number]; gpu: [number, number] }
export const usual: Limits = { cpu: [75, 90], gpu: [75, 85] }
/** Both limits lie between these. */
export const coolest = 30
export const hottest = 110

/** The other limit gives way, so that orange always comes before red. */
export function limit([warm, hot]: [number, number], which: 'warm' | 'hot', to: number): [number, number] {
  const fits = (v: number, low: number, high: number) => Math.min(high, Math.max(low, Math.round(v)))
  if (which === 'warm') {
    const now = fits(to, coolest, hottest - 1)
    return [now, Math.max(hot, now + 1)]
  }
  const now = fits(to, coolest + 1, hottest)
  return [Math.min(warm, now - 1), now]
}

interface About {
  /** Short enough for every tile */
  name: string
  /** The part of the PC, and what is measured of it */
  part: string
  what: string
  unit: string
  icon: string
  tone: Tone
  /** Missing where each PC has its own, and where there is none */
  max?: number
  /** Whose limits say from where it is warm, and hot */
  limits?: keyof Limits
}

export const gauges = {
  cpu: { name: 'CPU', part: 'CPU', what: 'Usage', unit: '%', icon: 'cpu', tone: 'blue', max: 100 },
  'cpu-temperature': { name: 'CPU temp', part: 'CPU', what: 'Temperature', unit: '°C', icon: 'thermometer', tone: 'coral', max: 100, limits: 'cpu' },
  gpu: { name: 'GPU', part: 'GPU', what: 'Usage', unit: '%', icon: 'graphics-card', tone: 'green', max: 100 },
  'gpu-temperature': { name: 'GPU temp', part: 'GPU', what: 'Temperature', unit: '°C', icon: 'thermometer', tone: 'coral', max: 100, limits: 'gpu' },
  'gpu-memory': { name: 'GPU memory', part: 'GPU', what: 'Memory', unit: 'GB', icon: 'memory', tone: 'green' },
  memory: { name: 'Memory', part: 'Memory', what: 'Memory', unit: 'GB', icon: 'memory', tone: 'violet' },
  download: { name: 'Download', part: 'Network', what: 'Download', unit: 'Mbps', icon: 'arrow-line-down', tone: 'teal' },
  upload: { name: 'Upload', part: 'Network', what: 'Upload', unit: 'Mbps', icon: 'arrow-line-up', tone: 'pink' },
} satisfies Record<string, About>
export type Gauge = keyof typeof gauges
export const allGauges = Object.keys(gauges) as Gauge[]

/** The designs for PC stats. Matches `Look` in `src/deck.rs`. */
export const looks = { duo: 'Duo', rings: 'Rings', bars: 'Bars', lines: 'Lines' }
export type Look = keyof typeof looks

/** What a tile is called if the owner doesn't name it. */
export function title(shown: Gauge[], look: Look = 'duo') {
  const first = gauges[shown[0]!]
  if (shown.length === 1) return first.name
  const mixed = shown.some((g) => gauges[g].part !== first.part)
  return mixed && look !== 'duo' ? 'This PC' : first.part
}

/** What the PC measured. `max` is only there where PCs differ. */
export interface Reading { value: number; max?: number }

/** One number on a tile. */
export interface Measured extends Pick<About, 'name' | 'part' | 'what' | 'icon'> {
  id: string
  /** As text, or a dash while there is none */
  value: string
  unit: string
  /** The last ones, the newest at the end, and the lowest and highest of them as text */
  past: number[]
  least: string
  most: string
  /** The top of the graph */
  max: number
  /** How much of that it is now, from 0 to 1 */
  share: number
  /** Only a temperature has one */
  heat?: 'fine' | 'warm' | 'hot'
}

/** The graph shows a minute, with a value for each second. */
export const MINUTE = 60

/** Short enough for the smallest tile. */
export function text(value: number, unit: string) {
  const small = unit === 'GB' ? value < 100 : unit === 'Mbps' && value < 10
  return small ? value.toFixed(1) : String(Math.round(value))
}

/** The top of a graph without a fixed one: a round number, so that it doesn't jump with every value. */
export function top(past: number[]) {
  const most = Math.max(1, ...past)
  const step = 10 ** Math.floor(Math.log10(most))
  return [1, 2, 5, 10].map((n) => n * step).find((n) => n >= most)!
}

/** Everything that a tile needs to know about one number. */
export function describe(id: string, { name, part, what, icon, unit, max, limits }: About, past: number[], last?: Reading | null, all = usual): Measured {
  const high = max || last?.max || top(past)
  const say = (v: number) => text(v, unit)
  // As it is shown: what reads 90 is 90
  const degrees = Math.round(last?.value ?? 0)
  const heat = limits && last ? (degrees >= all[limits][1] ? 'hot' : degrees >= all[limits][0] ? 'warm' : 'fine') : undefined
  return {
    id, name, part, what, icon, past, heat,
    value: last ? say(last.value) : '–',
    unit: last ? unit : '',
    least: past.length ? say(Math.min(...past)) : '',
    most: past.length ? say(Math.max(...past)) : '',
    max: high,
    share: last ? Math.min(1, Math.max(0, last.value / high)) : 0,
  }
}

/** A line through the values, in a 100 by 100 box. The newest is on the right. With `filled`, closed along the bottom. */
export function graph(past: number[], max: number, filled = false) {
  const values = past.slice(-MINUTE)
  // One value alone is a short line too
  if (values.length === 1) values.push(values[0]!)
  const x = (i: number) => (100 - ((values.length - 1 - i) / (MINUTE - 1)) * 100).toFixed(1)
  const points = values.map((v, i) => `${x(i)} ${(100 - (Math.min(v, max) / max) * 100).toFixed(1)}`)
  if (!points.length) return ''
  return `M${points.join('L')}${filled ? `V100H${x(0)}Z` : ''}`
}

/** The same line, but it uses the whole height: between 62 and 66 °C, it would be flat otherwise. */
export function closeUp(past: number[], max: number) {
  if (!past.length) return ''
  const air = max * 0.08
  const low = Math.max(0, Math.min(...past) - air)
  return graph(past.map((v) => v - low), Math.max(...past) + air - low)
}
