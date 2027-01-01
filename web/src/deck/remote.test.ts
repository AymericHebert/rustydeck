// What happens to changes when the connection drops, the permission ends, or another iPad edits too.
import { beforeEach, expect, test, vi } from 'vitest'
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
const actions = { copy: { name: 'Copy', confirm: false } }

let remote: Remote
let keys: string[]
const pc = () => FakeSocket.all.at(-1)!
const label = () => remote.deck.pages[0]!.tiles[0]!.label
/** What Main.svelte does after every change. */
const save = () => remote.save(JSON.stringify(remote.deck.saved))
const saves = () => pc().sent.filter((m) => m.type === 'save').map((m) => m.pages[0].tiles[0].label)
function letIn(shown: string, seconds = 900) {
  pc().letIn()
  pc().say({ type: 'deck', pages: pages(shown), wallpaper, actions })
  pc().say({ type: 'volume', volume: { level: 0.5, muted: false } })
  pc().say({ type: 'editing', seconds })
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
  remote = new Remote('wss://pc', fake as unknown as Keys)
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
  remote.deck.edit(true)
  rename('B')
  save()
  expect(saves()).toEqual(['B'])
})

test('changes made while the connection was lost are sent afterwards', () => {
  letIn('A')
  remote.deck.edit(true)
  pc().onclose?.()
  rename('B')
  remote.deck.edit(false)
  save()
  vi.advanceTimersByTime(300)
  letIn('A')
  expect(saves()).toEqual(['B'])
  expect(label()).toBe('B')
})

test('a change that got lost on the way is sent again', () => {
  letIn('A')
  remote.deck.edit(true)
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
  remote.deck.edit(true)
  rename('B')
  pc().say({ type: 'saved', ok: false, reason: 'Not allowed' })
  pc().say({ type: 'deck', pages: pages('A'), wallpaper, actions })
  save()
  expect(label()).toBe('A')
  expect(remote.deck.editing).toBe(false)
  expect(remote.deck.message).toBe('Not allowed')
  expect(saves()).toEqual(['B'])
})

test("another iPad's pages wait until editing ends, and never bounce back", () => {
  letIn('A')
  remote.deck.edit(true)
  pc().say({ type: 'deck', pages: pages('from the other'), wallpaper, actions })
  save()
  expect(label()).toBe('A')
  expect(saves()).toEqual([])
  remote.deck.edit(false)
  save()
  expect(label()).toBe('from the other')
  save()
  expect(saves()).toEqual([])
})

test('editing waits for permission, and ends with it', () => {
  letIn('A', 0)
  remote.deck.startEditing()
  expect(remote.deck.editing).toBe(false)
  expect(remote.deck.waiting).toBe(true)
  expect(pc().sent.at(-1)).toEqual({ type: 'edit' })
  pc().say({ type: 'editing', seconds: 900 })
  expect(remote.deck.editing).toBe(true)
  expect(remote.deck.waiting).toBe(false)
  for (let s = 0; s < 896; s++) {
    vi.advanceTimersByTime(1000)
    pc().say({ type: 'pong', n: s })
  }
  expect(remote.deck.editing).toBe(true)
  vi.advanceTimersByTime(1000)
  expect(remote.deck.editing).toBe(false)
  expect(remote.mayEdit).toBe(false)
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
  remote.deck.edit(true)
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

test('what actions do is forgotten soon after the permission ends', () => {
  letIn('A')
  const known = { copy: { name: 'Copy', confirm: false, do: 'keys', keys: 'Ctrl+C' } }
  pc().say({ type: 'deck', pages: pages('A'), wallpaper, actions: known })
  expect(remote.deck.content('copy')).toEqual({ do: 'keys', keys: 'Ctrl+C' })
  pc().say({ type: 'editing', seconds: 0 })
  vi.advanceTimersByTime(3000)
  expect(remote.deck.actions).toEqual(actions)
})

test('the wallpaper is saved like the tiles', () => {
  letIn('A')
  remote.deck.edit(true)
  remote.deck.setWallpaper({ ready: 'dunes' })
  save()
  expect(pc().sent.at(-1)).toMatchObject({ type: 'save', wallpaper: { ready: 'dunes' } })
})
