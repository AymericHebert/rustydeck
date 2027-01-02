// What happens to changes when the connection drops, or the PC doesn't accept them.
import { flushSync } from 'svelte'
import { beforeEach, describe, expect, test, vi } from 'vitest'
import { FakeSocket } from '../fake-socket.ts'
import type { Page } from './deck.svelte.ts'
import type { Keys } from './keys.ts'
import { Remote } from './remote.svelte.ts'

const pages = (label: string): Page[] => [
  {
    id: 'p', name: 'Page', icon: 'star',
    tiles: [{ id: 't', kind: 'button', label, icon: 'star', tone: 'plain', does: { tap: 'copy' } }],
    wide: { t: { x: 0, y: 0, w: 1, h: 1 } },
    tall: { t: { x: 0, y: 0, w: 1, h: 1 } },
  },
]
const wallpaper = { ready: 'hills' }
const theme = 'system'
const limits = { cpu: [75, 90], gpu: [75, 85] }
const actions = { copy: { name: 'Copy', confirm: false } }

let remote: Remote
let keys: string[]
const pc = () => FakeSocket.all.at(-1)!
const label = () => remote.deck.pages[0]!.tiles[0]!.label
/** What Window.svelte does after every change. */
const save = () => remote.save(JSON.stringify(remote.deck.saved))
const saves = () => pc().sent.filter((m) => m.type === 'save').map((m) => m.pages[0].tiles[0].label)
function letIn(shown: string) {
  pc().letIn()
  pc().say({ type: 'deck', pages: pages(shown), wallpaper, theme, hold: 3, limits, actions })
  pc().say({ type: 'volume', volume: { level: 0.5, muted: false } })
}
function rename(to: string) {
  remote.deck.pages[0]!.tiles[0]!.label = to
  save()
}
function reconnect() {
  pc().onclose?.()
  vi.advanceTimersByTime(300)
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('document', { addEventListener: () => {}, visibilityState: 'visible' })
  vi.stubGlobal('addEventListener', () => {})
  FakeSocket.all = []
  keys = ['good']
  const fake = {
    get current() { return keys[0] },
    works: () => {},
    wrong: () => (keys.shift(), keys.length > 0),
  }
  remote = new Remote('wss://pc', fake as unknown as Keys, true)
  remote.start()
})

test('tries every key, and then shows pairing', () => {
  keys = ['old', 'good']
  remote.start()
  pc().open()
  expect(pc().sent[0]!.key).toBe('old')
  pc().say({ type: 'unpaired' })
  pc().open()
  expect(pc().sent[0]!.key).toBe('good')
  letIn('A')
  expect(remote.paired).toBe(true)
  pc().say({ type: 'unpaired' })
  expect(remote.paired).toBe(false)
  const count = FakeSocket.all.length
  vi.advanceTimersByTime(60_000)
  expect(FakeSocket.all.length, 'a removed iPad stops trying').toBe(count)
})

test('nothing is saved unless something changed', () => {
  save()
  letIn('A')
  save()
  expect(saves()).toEqual([])
  rename('B')
  save()
  expect(saves()).toEqual(['B'])
})

test('changes made while the connection was lost are sent afterwards', () => {
  letIn('A')
  pc().onclose?.()
  rename('B')
  vi.advanceTimersByTime(300)
  letIn('A')
  expect(saves()).toEqual(['B'])
  expect(label()).toBe('B')
})

test('a change that got lost on the way is sent again', () => {
  letIn('A')
  rename('B')
  reconnect()
  letIn('A')
  expect(saves()).toEqual(['B'])
  pc().say({ type: 'saved', ok: true })
  reconnect()
  letIn('B')
  expect(saves()).toEqual([])
})

test('a refused change is taken back, and the reason is shown', () => {
  letIn('A')
  rename('B')
  pc().say({ type: 'saved', ok: false, reason: 'Not allowed' })
  pc().say({ type: 'deck', pages: pages('A'), wallpaper, theme, hold: 3, limits, actions })
  save()
  expect(label()).toBe('A')
  expect(remote.deck.message).toBe('Not allowed')
  expect(saves()).toEqual(['B'])
})

test('changes from another window are taken over, and never bounce back', () => {
  letIn('A')
  pc().say({ type: 'deck', pages: pages('from the other'), wallpaper, theme, hold: 3, limits, actions })
  expect(label()).toBe('from the other')
  save()
  expect(saves()).toEqual([])
})

test('a change here is not lost when another window saves at the same time', () => {
  letIn('A')
  remote.deck.pages[0]!.tiles[0]!.label = 'B'
  pc().say({ type: 'deck', pages: pages('from the other'), wallpaper, theme, hold: 3, limits, actions })
  expect(label()).toBe('B')
  save()
  expect(saves()).toEqual(['B'])
})

test('an action says how it went, also when the connection drops', async () => {
  letIn('A')
  const tile = remote.deck.pages[0]!.tiles[0]!
  void remote.deck.act(tile, 'tap')
  expect(remote.deck.notices.t!.state).toBe('running')
  const { n, action, confirmed } = pc().sent.at(-1)!
  expect({ action, confirmed }).toEqual({ action: 'copy', confirmed: false })
  pc().say({ type: 'ran', n, ok: false, reason: 'The PC is locked', more: 'A sentence.' })
  await vi.advanceTimersByTimeAsync(0)
  expect(remote.deck.notices.t).toEqual({ state: 'failed', text: 'The PC is locked' })
  expect(remote.deck.message).toBe('A sentence.')

  void remote.deck.act(tile, 'tap')
  pc().onclose?.()
  await vi.advanceTimersByTimeAsync(0)
  expect(remote.deck.notices.t).toEqual({ state: 'failed', text: 'No connection' })
  await vi.advanceTimersByTimeAsync(3000)
  expect(remote.deck.notices.t).toBeUndefined()
})

test('the slider does not jump back while a finger moves it', () => {
  letIn('A')
  const slider = { kind: 'slider' } as never
  remote.setValue(slider, 0.8)
  pc().say({ type: 'volume', volume: { level: 0.5, muted: false } })
  expect(remote.value(slider)).toBe(0.8)
  for (const level of [0.7, 0.6, 0.55]) remote.setValue(slider, level)
  vi.advanceTimersByTime(50)
  const sent = pc().sent.filter((m) => m.type === 'volume').map((m) => m.level)
  expect(sent.at(-1)).toBe(0.55)
  expect(sent.length).toBeLessThan(3)
  pc().say({ type: 'volume', volume: { level: 0.55, muted: true } })
  expect(remote.isOn(slider)).toBe(false)
  vi.advanceTimersByTime(700)
  pc().say({ type: 'volume', volume: { level: 0.2, muted: false } })
  expect(remote.value(slider)).toBe(0.2)
})

test('a new action is sent with the tiles that use it, also when Undo brings it back', () => {
  letIn('A')
  const tile = () => remote.deck.pages[0]!.tiles[0]!
  const sent = () => Object.values(pc().sent.filter((m) => m.type === 'save').at(-1)!.actions)
  remote.deck.setDeed(tile(), 'tap', { do: 'keys', keys: 'F5' }, 'Reload')
  save()
  expect(sent()).toEqual([{ name: 'Reload', confirm: false, do: 'keys', keys: 'F5' }])
  remote.deck.setDeed(tile(), 'tap', null)
  save()
  expect(sent()).toEqual([])
  remote.deck.undo()
  save()
  expect(sent()).toHaveLength(1)
})

test('the wallpaper, and light or dark, are saved like the tiles', () => {
  letIn('A')
  remote.deck.setWallpaper({ ready: 'dunes' })
  remote.deck.setTheme('dark')
  remote.deck.setHold(5)
  remote.deck.setLimit('cpu', 'hot', 95)
  save()
  expect(pc().sent.at(-1)).toMatchObject({ type: 'save', wallpaper: { ready: 'dunes' }, theme: 'dark', hold: 5, limits: { cpu: [75, 95], gpu: [75, 85] } })
})

test('opens itself again when the program on the PC was replaced', () => {
  const reload = vi.fn()
  vi.stubGlobal('location', { reload })
  letIn('A')
  reconnect()
  pc().letIn()
  expect(reload).not.toHaveBeenCalled()
  reconnect()
  pc().letIn('1.1')
  expect(reload).toHaveBeenCalledOnce()
})

describe('what the PC tells', () => {
  let ipad: Remote
  const at = { x: 0, y: 0, w: 2, h: 1 }
  const page = (id: string, tile: Partial<Page['tiles'][0]>): Page =>
    ({ id, name: id, icon: 'star', tiles: [{ id: 't', kind: 'button', label: '', icon: 'star', tone: 'plain', does: {}, ...tile }], wide: { t: at }, tall: { t: at } })
  const watched = () => pc().sent.filter((m) => m.type === 'watch').map(({ gauges, media }) => ({ gauges, media }))
  const say = (message: object) => {
    pc().say(message)
    flushSync()
  }
  const deck = () => say({ type: 'deck', pages: [page('desk', {}), page('stats', { kind: 'stat', gauges: ['gpu'] }), page('music', { kind: 'media' })], automatic: true, wallpaper, theme, hold: 3, limits, actions })
  const now = () => ipad.deck.current!.id

  beforeEach(() => {
    ipad = new Remote('wss://pc', { current: 'good', works: () => {}, wrong: () => false } as unknown as Keys)
    ipad.start()
    pc().letIn()
    deck()
  })

  test('only what is in view is measured, and again after a lost connection', () => {
    expect(watched()).toEqual([])
    ipad.deck.go(1)
    flushSync()
    ipad.deck.go(2)
    flushSync()
    ipad.deck.go(0)
    flushSync()
    expect(watched()).toEqual([{ gauges: ['gpu'], media: false }, { gauges: [], media: true }, { gauges: [], media: false }])
    ipad.deck.go(1)
    flushSync()
    reconnect()
    pc().letIn()
    deck()
    expect(watched()).toEqual([{ gauges: ['gpu'], media: false }])
  })

  test('the page follows the program, but never under a finger', () => {
    say({ type: 'front', n: 1, page: 'music' })
    expect(now()).toBe('music')
    ipad.deck.touching = 1
    say({ type: 'front', n: 2, page: null })
    expect(now()).toBe('music')
    ipad.deck.touching = 0
    flushSync()
    expect(now()).toBe('desk')
    say({ type: 'front', n: 3, page: 'gone' })
    expect(now()).toBe('desk')
  })

  test('a page that was chosen by hand stays, and so does a locked one', () => {
    say({ type: 'front', n: 1, page: 'music' })
    ipad.deck.turn(1)
    flushSync()
    say({ type: 'front', n: 1, page: 'music' })
    expect(now()).toBe('stats')
    ipad.deck.setLocked(true)
    say({ type: 'front', n: 2, page: 'music' })
    expect(now()).toBe('stats')
    ipad.deck.setLocked(false)
    flushSync()
    expect(now()).toBe('music')
  })
})
