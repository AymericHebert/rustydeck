// A pretend PC for the stat designs, and what a card can show of it.
import type { Tone } from '../deck/deck.svelte.ts'
import { MINUTE, text } from '../deck/gauges.ts'

interface About { part: string; name: string; unit: string; max: number; usual: number; swing: number; /** From where it is warm, and hot */ hot?: [number, number] }
export const things = {
  'gpu.load': { part: 'GPU', name: 'Usage', unit: '%', max: 100, usual: 68, swing: 15 },
  'gpu.temp': { part: 'GPU', name: 'Temperature', unit: '°C', max: 100, usual: 64, swing: 3, hot: [75, 85] },
  'gpu.memory': { part: 'GPU', name: 'Memory', unit: 'GB', max: 16, usual: 9.4, swing: 0.3 },
  'gpu.power': { part: 'GPU', name: 'Power', unit: 'W', max: 300, usual: 214, swing: 30 },
  'gpu.fan': { part: 'GPU', name: 'Fan', unit: '%', max: 100, usual: 42, swing: 3 },
  'cpu.load': { part: 'CPU', name: 'Usage', unit: '%', max: 100, usual: 31, swing: 14 },
  'cpu.temp': { part: 'CPU', name: 'Temperature', unit: '°C', max: 100, usual: 77, swing: 3, hot: [75, 90] },
  'cpu.speed': { part: 'CPU', name: 'Speed', unit: 'GHz', max: 5.7, usual: 4.9, swing: 0.4 },
  'ram': { part: 'RAM', name: 'Memory', unit: 'GB', max: 32, usual: 17.2, swing: 0.3 },
  'down': { part: 'Network', name: 'Download', unit: 'Mbps', max: 200, usual: 84, swing: 40 },
  'up': { part: 'Network', name: 'Upload', unit: 'Mbps', max: 20, usual: 6, swing: 3 },
  'disk': { part: 'Drive C', name: 'Used', unit: 'GB', max: 2000, usual: 1240, swing: 0 },
} satisfies Record<string, About>
export type Thing = keyof typeof things

export type Look = 'duo' | 'rings' | 'bars' | 'lines'
export interface Group { title: string; shows: Thing[] }
export interface Card {
  look: Look
  groups: Group[]
  tone: Tone
  /** A warm temperature turns orange, and a hot one red */
  heat: boolean
}

const clamp = (v: number, most: number) => Math.min(most, Math.max(0, v))
const wander = (from: number, { usual, swing, max }: About) => clamp(from + (usual - from) * 0.15 + (Math.random() - 0.5) * swing, max)

class Machine {
  private past = $state.raw(
    Object.fromEntries(
      Object.entries(things).map(([id, about]) => {
        const values: number[] = [about.usual]
        while (values.length < MINUTE) values.push(wander(values.at(-1)!, about))
        return [id, values]
      }),
    ) as Record<Thing, number[]>,
  )

  start() {
    const timer = setInterval(() => {
      this.past = Object.fromEntries(Object.entries(this.past).map(([id, old]) => [id, [...old.slice(1), wander(old.at(-1)!, things[id as Thing])]])) as Record<Thing, number[]>
    }, 1000)
    return () => clearInterval(timer)
  }

  read(id: Thing) {
    const about: About = things[id]
    const past = this.past[id]
    const now = past.at(-1)!
    const [warm, hot] = about.hot ?? [Infinity, Infinity]
    const say = (v: number) => (about.unit === 'GHz' ? v.toFixed(1) : text(v, about.unit))
    return {
      ...about, id, past, value: say(now), least: say(Math.min(...past)), most: say(Math.max(...past)), share: now / about.max,
      heat: now >= hot ? 'hot' : now >= warm ? 'warm' : about.hot ? 'fine' : undefined,
    }
  }
}
export const machine = new Machine()

/** What the page “Try it” changes. */
export const own = $state<Card>({ look: 'duo', groups: [{ title: 'GPU', shows: ['gpu.load', 'gpu.temp'] }], tone: 'green', heat: true })
