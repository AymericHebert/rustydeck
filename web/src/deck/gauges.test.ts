import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Tile } from './deck.svelte.ts'
import { closeUp, type Gauge, graph, limit, text, title, top } from './gauges.ts'
import { Stats } from './stats.svelte.ts'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())
const tile = (...gauges: Gauge[]) => ({ gauges }) as Tile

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
  expect(stats.of(tile('cpu'))[0]).toMatchObject({ value: '–', past: [] })
  for (let i = 0; i < 70; i++) {
    stats.receive({ cpu: { value: i }, memory: { value: 14.2, max: 32 }, 'cpu-temperature': null })
    vi.advanceTimersByTime(1000)
  }
  expect(stats.of(tile('cpu'))[0]!.past).toHaveLength(60)
  expect(stats.of(tile('memory'))[0]).toMatchObject({ value: '14.2', unit: 'GB', max: 32 })
  expect(stats.of(tile('cpu-temperature'))[0]).toMatchObject({ value: '–', unit: '' })
  expect([stats.last('cpu-temperature'), stats.last('gpu')]).toEqual([null, undefined])
  vi.advanceTimersByTime(10_000)
  stats.receive({ cpu: { value: 5 } })
  expect(stats.of(tile('cpu'))[0]!.past).toEqual([5])
})

test('a tile shows its numbers in the order of the owner, with their range and how hot they are', () => {
  const stats = new Stats()
  const at = (cpu: number, gpu: number) => stats.receive({ 'cpu-temperature': { value: cpu }, 'gpu-temperature': { value: gpu }, memory: { value: 16, max: 32 } })
  at(60, 74)
  at(76, 85)
  const shown = stats.of(tile('gpu-temperature', 'memory', 'cpu-temperature', 'upload'))
  expect(shown.map((s) => [s.id, s.heat, s.least, s.most, s.share])).toEqual([
    ['gpu-temperature', 'hot', '74', '85', 0.85],
    ['memory', undefined, '16.0', '16.0', 0.5],
    ['cpu-temperature', 'warm', '60', '76', 0.76],
    ['upload', undefined, '', '', 0],
  ])
  at(74, 50)
  expect(stats.of(tile('cpu-temperature', 'gpu-temperature')).map((s) => s.heat)).toEqual(['fine', 'fine'])
})

test('a tile has a name of its own only when that helps', () => {
  expect([title(['cpu-temperature']), title(['gpu', 'gpu-temperature']), title(['gpu', 'cpu']), title(['gpu', 'cpu'], 'bars')]).toEqual(['CPU temp', 'GPU', 'GPU', 'This PC'])
})

test('a close look at a temperature is no flat line, and stays in its box', () => {
  const heights = closeUp([62, 64, 66], 100).slice(1).split('L').map((p) => Number(p.split(' ')[1]))
  expect(heights).toEqual([60, 50, 40])
  expect([closeUp([], 100), closeUp([0, 0], 100)]).toEqual(['', 'M98.3 100.0L100.0 100.0'])
})

test('the owner decides what is hot, and what reads 90 is 90', () => {
  const stats = new Stats()
  const heat = (cpu: number, gpu: number, ...limits: Parameters<Stats['of']>[1][]) => {
    stats.receive({ 'cpu-temperature': { value: cpu }, 'gpu-temperature': { value: gpu } })
    return stats.of(tile('cpu-temperature', 'gpu-temperature'), ...limits).map((s) => s.heat)
  }
  expect(heat(89.6, 74.4)).toEqual(['hot', 'fine'])
  expect(heat(89.6, 74.4, { cpu: [91, 99], gpu: [60, 74] })).toEqual(['fine', 'hot'])
})

test('orange always comes before red', () => {
  expect([limit([75, 90], 'warm', 80), limit([75, 90], 'warm', 95), limit([75, 90], 'hot', 70), limit([75, 90], 'hot', 300), limit([75, 90], 'warm', 500), limit([75, 90], 'hot', 0)])
    .toEqual([[80, 90], [95, 96], [69, 70], [75, 110], [109, 110], [30, 31]])
})
