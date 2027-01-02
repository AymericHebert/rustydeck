// The PC stats that have arrived, and their last minute.
import type { Tile } from './deck.svelte.ts'
import { type Gauge, gauges, type Measured, MINUTE, type Reading, text, top } from './gauges.ts'

/** After a longer silence than this, the old values say nothing about the line to the new ones. */
const GAP = 4000

interface Past { last: Reading | null; values: number[]; at: number }

export class Stats {
  private all = $state.raw<Partial<Record<Gauge, Past>>>({})

  receive(readings: Partial<Record<Gauge, Reading | null>>) {
    const now = performance.now()
    const next = { ...this.all }
    for (const [name, last] of Object.entries(readings) as [Gauge, Reading | null][]) {
      const before = next[name]
      const values = before && now - before.at < GAP ? before.values : []
      next[name] = { last, values: last ? [...values, last.value].slice(-MINUTE) : values, at: now }
    }
    this.all = next
  }

  /** Nothing while it is unknown, and `null` if this PC doesn't tell. */
  last(gauge: Gauge): Reading | null | undefined {
    return this.all[gauge]?.last
  }

  of({ gauge = 'cpu' }: Tile): Measured {
    const { unit, ...about } = gauges[gauge]
    const { last, values = [] } = this.all[gauge] ?? {}
    return {
      value: last ? text(last.value, unit) : '–',
      unit: last ? unit : '',
      past: values,
      max: ('max' in about && about.max) || last?.max || top(values),
    }
  }
}
