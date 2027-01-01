import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { FakeSocket } from './fake-socket.ts'
import { Live, type Message } from './live.ts'

const last = () => FakeSocket.all.at(-1)!
let live: Live
let heard: Message[]

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
  FakeSocket.all = []
  heard = []
  live = new Live('ws://pc', { hello: () => ({ type: 'hello', key: 'k' }), message: (m) => heard.push(m), changed: () => {} })
  live.start()
})
afterEach(() => {
  live.stop()
  vi.useRealTimers()
})

test('shows the key first, and sends nothing else until the PC lets it in', () => {
  last().open()
  expect(last().sent).toEqual([{ type: 'hello', key: 'k' }])
  expect(live.send({ type: 'run' })).toBe(false)
  vi.advanceTimersByTime(2000)
  expect(last().sent.length).toBe(1)
  expect(live.state).toBe('connecting')
  last().say({ type: 'welcome' })
  expect(live.state).toBe('connected')
  expect(live.send({ type: 'run' })).toBe(true)
  last().say({ type: 'pong', n: 0 })
  expect(heard.map((m) => m.type)).toEqual(['welcome'])
})

test('connects again when the PC closes the connection', () => {
  last().letIn()
  last().onclose?.()
  expect(live.state).toBe('waiting')
  expect(live.send({ type: 'run' })).toBe(false)
  vi.advanceTimersByTime(300)
  last().letIn()
  expect(live.state).toBe('connected')
  expect(FakeSocket.all.length).toBe(2)
})

test('notices a silent connection, as when Wi-Fi drops', () => {
  last().letIn()
  vi.advanceTimersByTime(6000)
  expect(FakeSocket.all.length).toBeGreaterThan(1)
  expect(FakeSocket.all[0]!.readyState).toBe(3)
})

test('stays connected while the PC answers', () => {
  last().letIn()
  for (let i = 0; i < 30; i++) {
    last().say({ type: 'pong', n: i })
    vi.advanceTimersByTime(1000)
  }
  expect(FakeSocket.all.length).toBe(1)
})

test('keeps trying for as long as it takes', () => {
  vi.advanceTimersByTime(600_000)
  expect(FakeSocket.all.length).toBeGreaterThan(50)
  live.hurry()
  last().letIn()
  expect(live.state).toBe('connected')
})

test('hurry connects without waiting, and stop ends it', () => {
  last().letIn()
  last().onclose?.()
  live.hurry()
  expect(live.state).toBe('connecting')
  live.stop()
  const count = FakeSocket.all.length
  vi.advanceTimersByTime(60_000)
  expect(FakeSocket.all.length).toBe(count)
})
