import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Tile } from './deck.svelte.ts'
import { type Gauge, graph, text, top } from './gauges.ts'
import { Stats } from './stats.svelte.ts'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())
const tile = (gauge: Gauge) => ({ gauge }) as Tile

test('numbers fit on a small tile', () => {
  expect([text(12.6, '%'), text(54.4, '°C'), text(14.23, 'GB'), text(128.4, 'GB'), text(3.44, 'Mbps'), text(84.2, 'Mbps')]).toEqual(['13', '54', '14.2', '128', '3.4', '84'])
})

test('a graph without a top of its own gets a round one', () => {
  expect([[], [0.3], [3.4], [84.2], [940]].map(top)).toEqual([1, 1, 5, 100, 1000])
})

test('the newest value is on the right, and a minute fills the tile', () => {
  expect(graph([], 100)).toBe('')
  expect(graph([50, 100], 100)).toBe('M98.3 50.0L100.0 0.0')
  expect(graph(Array(90).fill(200), 100, true)).toMatch(/^M0\.0 0\.0L.*L100\.0 0\.0V100H0\.0Z$/)
})

test('the last minute grows, and starts again after a pause', () => {
  const stats = new Stats()
  expect(stats.of(tile('cpu'))).toMatchObject({ value: '–', past: [] })
  for (let i = 0; i < 70; i++) {
    stats.receive({ cpu: { value: i }, memory: { value: 14.2, max: 32 }, 'cpu-temperature': null })
    vi.advanceTimersByTime(1000)
  }
  expect(stats.of(tile('cpu')).past).toHaveLength(60)
  expect(stats.of(tile('memory'))).toMatchObject({ value: '14.2', unit: 'GB', max: 32 })
  expect(stats.of(tile('cpu-temperature'))).toMatchObject({ value: '–', unit: '' })
  expect([stats.last('cpu-temperature'), stats.last('gpu')]).toEqual([null, undefined])
  vi.advanceTimersByTime(10_000)
  stats.receive({ cpu: { value: 5 } })
  expect(stats.of(tile('cpu')).past).toEqual([5])
})
