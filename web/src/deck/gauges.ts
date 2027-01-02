// What a tile with a PC stat can show. Matches `Gauge` in `src/stats.rs`.
import type { Tone } from './deck.svelte.ts'

interface About { name: string; unit: string; icon: string; tone: Tone; /** Missing where each PC has its own, and where there is none */ max?: number }

export const gauges = {
  cpu: { name: 'CPU', unit: '%', icon: 'cpu', tone: 'blue', max: 100 },
  'cpu-temperature': { name: 'CPU temp', unit: '°C', icon: 'thermometer', tone: 'coral', max: 100 },
  memory: { name: 'Memory', unit: 'GB', icon: 'memory', tone: 'violet' },
  gpu: { name: 'GPU', unit: '%', icon: 'graphics-card', tone: 'green', max: 100 },
  'gpu-temperature': { name: 'GPU temp', unit: '°C', icon: 'thermometer', tone: 'coral', max: 100 },
  'gpu-memory': { name: 'Video memory', unit: 'GB', icon: 'memory', tone: 'green' },
  download: { name: 'Download', unit: 'Mbps', icon: 'arrow-line-down', tone: 'teal' },
  upload: { name: 'Upload', unit: 'Mbps', icon: 'arrow-line-up', tone: 'pink' },
} satisfies Record<string, About>
export type Gauge = keyof typeof gauges
export const allGauges = Object.keys(gauges) as Gauge[]

/** What the PC measured. `max` is only there where PCs differ. */
export interface Reading { value: number; max?: number }

/** What a tile shows. */
export interface Measured {
  /** As text, or a dash while there is none */
  value: string
  unit: string
  /** The last ones, the newest at the end */
  past: number[]
  /** The top of the graph */
  max: number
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
