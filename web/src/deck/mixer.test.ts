// What a page shows of rustymix while fingers and rustymix both change it.
import { beforeEach, expect, test, vi } from 'vitest'
import type { Outcome } from './deck.svelte.ts'
import { type Faders, Mix, type Shown, type Wish } from './mixer.svelte.ts'

const faders = (more: Partial<Faders> = {}): Faders => ({
  groups: [0.8, 0.6, 0.4, 1].map((volume) => ({ volume, muted: false })),
  mic: { volume: 0.7, muted: false }, master: { volume: 1, muted: true }, balance: 0, wheel: false, headset: null, ...more,
})
const ready = (more?: Partial<Faders>): Shown => ({ state: 'ready', startable: true, faders: faders(more) })

let mix: Mix
let sent: Wish[]
let said: string[]
let answer: Outcome

beforeEach(() => {
  vi.useFakeTimers()
  ;[sent, said, answer] = [[], [], { ok: true }]
  mix = new Mix(async (wish) => (sent.push(wish), answer), (text) => said.push(text))
  mix.receive(ready())
})

test('every volume is where it belongs, and what is muted makes no sound', () => {
  mix.hear([0.1, 0.2, 0.3, 0.4, 0.5, 0.6])
  expect([mix.volume('game'), mix.volume('aux'), mix.volume('mic'), mix.volume('master')]).toEqual([0.8, 1, 0.7, 1])
  expect([mix.level('chat'), mix.level('mic'), mix.level('master')]).toEqual([0.2, 0.5, 0])
})

test('a finger is never pulled back by late news, and the last place always arrives', () => {
  for (let n = 1; n <= 20; n++) {
    mix.setVolume('game', 0.8 - n / 100)
    vi.advanceTimersByTime(10)
    mix.receive(ready())
    expect(mix.volume('game')).toBeCloseTo(0.8 - n / 100)
  }
  vi.advanceTimersByTime(100)
  expect(sent.length).toBeLessThan(8)
  expect(sent.at(-1)).toEqual({ do: 'volume', channel: 'game', level: expect.closeTo(0.6) })
  // Another fader has its own news meanwhile
  mix.receive(ready({ mic: { volume: 0.1, muted: false } }))
  expect(mix.volume('mic')).toBe(0.1)
  vi.advanceTimersByTime(1000)
  expect(mix.volume('game'), 'and then it is where rustymix says').toBe(0.8)
})

test('the ChatMix stays in the middle near it', () => {
  mix.setBalance(0.51)
  expect(mix.balance).toBe(0.5)
  expect(sent).toEqual([{ do: 'balance', to: 0 }])
  vi.advanceTimersByTime(50)
  mix.setBalance(0.75)
  expect(sent.at(-1)).toEqual({ do: 'balance', to: 0.5 })
})

test('an app moves at once, and goes back if the PC refuses it', async () => {
  const app = (key: string, group: string) => ({ key, name: key, group, playing: true, icon: false })
  mix.play([app('a.exe', 'Game'), app('b.exe', 'Chat')])
  mix.move('a.exe', 'mic')
  mix.move('a.exe', 'game')
  mix.move('gone.exe', 'chat')
  expect(sent).toEqual([])
  answer = { ok: false, reason: 'The PC is locked' }
  mix.move('a.exe', 'chat')
  expect(mix.inside('chat').map((a) => a.key)).toEqual(['a.exe', 'b.exe'])
  await vi.advanceTimersByTimeAsync(0)
  expect(mix.inside('game').map((a) => a.key)).toEqual(['a.exe'])
  expect(said).toEqual(['The PC is locked.'])
})
