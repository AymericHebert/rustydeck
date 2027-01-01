import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Delays } from './delay.ts'
import { Live } from './live.ts'

class FakeSocket {
  static OPEN = 1
  static all: FakeSocket[] = []
  readyState = 0
  sent: { type: string; n: number }[] = []
  onopen: (() => void) | null = null
  onclose: (() => void) | null = null
  onmessage: ((event: { data: string }) => void) | null = null
  constructor() {
    FakeSocket.all.push(this)
  }
  send(text: string) {
    this.sent.push(JSON.parse(text))
  }
  close() {
    this.readyState = 3
  }
  open() {
    this.readyState = 1
    this.onopen?.()
  }
  answer() {
    const last = this.sent.at(-1)!
    this.onmessage?.({ data: JSON.stringify({ type: 'pong', n: last.n }) })
  }
}

const last = () => FakeSocket.all.at(-1)!
let live: Live

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
  FakeSocket.all = []
  live = new Live('ws://pc', () => {})
  live.start()
})
afterEach(() => {
  live.stop()
  vi.useRealTimers()
})

test('measures the delay', () => {
  last().open()
  vi.advanceTimersByTime(12)
  last().answer()
  expect(live.delays.summary()).toMatchObject({ count: 1, median: 12 })
})

test('connects again when the PC closes the connection', () => {
  last().open()
  last().onclose?.()
  expect(live.state).toBe('waiting')
  vi.advanceTimersByTime(300)
  last().open()
  expect(live.state).toBe('connected')
  expect(live.reconnections).toBe(1)
})

test('notices a silent connection, as when Wi-Fi drops', () => {
  last().open()
  vi.advanceTimersByTime(6000)
  expect(FakeSocket.all.length).toBeGreaterThan(1)
  expect(FakeSocket.all[0]!.readyState).toBe(3)
})

test('stays connected while the PC answers', () => {
  last().open()
  for (let i = 0; i < 30; i++) {
    last().answer()
    vi.advanceTimersByTime(1000)
  }
  expect(FakeSocket.all.length).toBe(1)
})

test('keeps trying for as long as it takes', () => {
  vi.advanceTimersByTime(600_000)
  expect(FakeSocket.all.length).toBeGreaterThan(50)
  live.hurry()
  last().open()
  expect(live.state).toBe('connected')
  expect(live.reconnections).toBe(0)
})

test('hurry connects without waiting', () => {
  last().open()
  last().onclose?.()
  live.hurry()
  expect(live.state).toBe('connecting')
})

test('delay summary', () => {
  const delays = new Delays(100)
  expect(delays.summary()).toBeNull()
  for (let i = 1; i <= 200; i++) delays.add(i)
  expect(delays.summary()).toEqual({ count: 100, median: 150, p95: 195, max: 200 })
})
