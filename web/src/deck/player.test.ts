// The music between the PC's news, and the moment after a button was pressed.
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { type Command, RemotePlayer } from './player.svelte.ts'

const news = { title: 'A', artist: 'B', playing: true, length: 200, position: 10, rate: 1, cover: null, framed: false, can: { toggle: true, next: true, previous: true, seek: true } }
let player: RemotePlayer
let sent: Command[]
let works = true

beforeEach(() => {
  vi.useFakeTimers()
  sent = []
  works = true
  player = new RemotePlayer(async (command) => (sent.push(command), { ok: works }), async (id) => `blob:${id}`)
  player.receive(news)
})
afterEach(() => void vi.useRealTimers())

test('counts the seconds by itself, and stops at the end and while paused', () => {
  vi.advanceTimersByTime(5000)
  expect(player.position()).toBeCloseTo(15)
  vi.advanceTimersByTime(900_000)
  expect(player.position()).toBe(200)
  player.receive({ ...news, playing: false })
  vi.advanceTimersByTime(5000)
  expect(player.position()).toBe(10)
  player.receive(null)
  expect(player.song).toBe(null)
})

test('a button works at once, and old news does not take it back', () => {
  void player.do({ what: 'pause' })
  expect(sent).toEqual([{ what: 'pause' }])
  expect(player.song!.playing).toBe(false)
  player.receive({ ...news, position: 10.5 })
  expect(player.song!.playing).toBe(false)
  player.receive({ ...news, playing: false, position: 11 })
  expect(player.position()).toBe(11)
  // From here the PC is right again
  player.receive({ ...news, position: 12 })
  expect(player.song!.playing).toBe(true)
})

test('if the PC keeps saying something else, it is right', () => {
  void player.do({ what: 'seek', to: 100 })
  expect(player.position()).toBe(100)
  player.receive({ ...news, position: 11 })
  expect(player.position()).toBe(100)
  vi.advanceTimersByTime(1600)
  expect(player.position()).toBeCloseTo(12.6)
})

test('another song shows at once', () => {
  void player.do({ what: 'pause' })
  player.receive({ ...news, title: 'C', position: 0 })
  expect(player.song!.title).toBe('C')
})

test('what failed is taken back', async () => {
  works = false
  await player.do({ what: 'pause' })
  expect(player.song!.playing).toBe(true)
})

test('the cover of a song that is over never shows', async () => {
  player.receive({ ...news, cover: 'one' })
  player.receive({ ...news, title: 'C', cover: 'two' })
  await vi.advanceTimersByTimeAsync(10)
  expect(player.cover).toBe('blob:two')
  player.receive({ ...news, title: 'D', cover: null })
  await vi.advanceTimersByTimeAsync(10)
  expect(player.cover).toBeUndefined()
})
