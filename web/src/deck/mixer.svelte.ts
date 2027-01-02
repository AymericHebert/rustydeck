// rustymix's mixer, as a page shows it. Matches `src/mixer.rs`.
import type { Outcome, Tone } from './deck.svelte.ts'

export type Channel = 'game' | 'chat' | 'media' | 'aux' | 'mic' | 'master'
/** In rustymix's order, which is also that of the levels */
export const channels: Record<Channel, { name: string; tone: Tone; icon: string }> = {
  game: { name: 'Game', tone: 'coral', icon: 'game-controller' },
  chat: { name: 'Chat', tone: 'blue', icon: 'chat-circle' },
  media: { name: 'Media', tone: 'violet', icon: 'music-notes' },
  aux: { name: 'Aux', tone: 'green', icon: 'squares-four' },
  mic: { name: 'Mic', tone: 'pink', icon: 'microphone' },
  master: { name: 'Master', tone: 'teal', icon: 'sliders-horizontal' },
}
export const allChannels = Object.keys(channels) as Channel[]

export type State = 'unknown' | 'closed' | 'starting' | 'old' | 'newer' | 'off' | 'ready'
interface Fader { volume: number; muted: boolean }
export interface Faders {
  /** Game, Chat, Media and Aux */
  groups: Fader[]
  mic: Fader
  master: Fader
  /** From -1 for all Game to 1 for all Chat */
  balance: number
  /** The wheel on the headset sets that, and nobody else can */
  wheel: boolean
  /** `level` is in percent, and missing while the headset is off */
  headset: { level: number | null; charging: boolean } | null
}
export interface Shown { state: State; /** Whether it can be started from here */ startable: boolean; faders: Faders | null }
/** An app that has sound open. `key` is its file name. */
export interface Sound { key: string; name: string; group: string; playing: boolean; icon: boolean }

export type Wish =
  | { do: 'volume'; channel: Channel; level: number }
  | { do: 'mute'; channel: Channel; on: boolean }
  | { do: 'balance'; to: number }
  | { do: 'move'; app: string; to: Channel }
  | { do: 'start' }

/** What is there instead of the mixer, and what helps */
export const closed: Record<Exclude<State, 'ready' | 'unknown'>, { title: string; text: string }> = {
  closed: { title: 'rustymix is closed', text: 'The mixer comes back by itself when it opens.' },
  starting: { title: 'rustymix is starting', text: 'The mixer comes back by itself when it is open.' },
  old: { title: 'Your rustymix is too old', text: 'This needs rustymix 0.7.0 or newer. Download the new one on the PC.' },
  newer: { title: 'Your rustydeck is too old', text: 'This rustymix needs a newer rustydeck. Download it on the PC.' },
  off: { title: 'rustymix keeps others out', text: 'On the PC, open rustymix, then Settings, and turn on “Let rustydeck control RustyMix”.' },
}

/** While a finger moves something, rustymix's own news about it is late. */
const OWN_FOR = 600
const EVERY = 40
const SILENCE = [0, 0, 0, 0, 0, 0]

export class Mix {
  private told = $state.raw<Shown>({ state: 'unknown', startable: false, faders: null })
  private levels = $state.raw<number[]>(SILENCE)
  private sounds = $state.raw<Sound[]>([])
  /** What fingers set just now */
  private own = $state<Record<string, number | boolean | string>>({})
  private timers = new Map<string, { timer: ReturnType<typeof setTimeout>; sent: number }>()

  constructor(private readonly send: (wish: Wish) => Promise<Outcome>, private readonly say: (text: string) => void) {}

  receive(shown: Shown) {
    this.told = shown
    if (shown.state !== 'ready') this.sounds = []
  }
  hear(levels: number[]) {
    this.levels = levels
  }
  play(sounds: Sound[]) {
    this.sounds = sounds
  }

  get state() {
    return this.told.state
  }
  get startable() {
    return this.told.startable
  }
  get wheel() {
    return this.told.faders?.wheel ?? false
  }
  get headset() {
    return this.told.faders?.headset ?? null
  }
  private fader(channel: Channel): Fader {
    const { faders } = this.told
    const one = channel === 'mic' || channel === 'master' ? faders?.[channel] : faders?.groups[allChannels.indexOf(channel)]
    return one ?? { volume: 0, muted: false }
  }
  /** All of these are from 0 to 1. */
  volume(channel: Channel) {
    return (this.own[`volume ${channel}`] as number | undefined) ?? this.fader(channel).volume
  }
  level(channel: Channel) {
    return this.muted(channel) ? 0 : (this.levels[allChannels.indexOf(channel)] ?? 0)
  }
  muted(channel: Channel) {
    return (this.own[`mute ${channel}`] as boolean | undefined) ?? this.fader(channel).muted
  }
  /** 0 is all Game, and 1 all Chat */
  get balance() {
    return (this.own.balance as number | undefined) ?? ((this.told.faders?.balance ?? 0) + 1) / 2
  }
  private groupOf = ({ key, group }: Sound) => (this.own[`app ${key}`] as string | undefined) ?? group.toLowerCase()
  inside(channel: Channel) {
    return this.sounds.filter((s) => this.groupOf(s) === channel)
  }

  setVolume(channel: Channel, level: number) {
    this.set(`volume ${channel}`, level, { do: 'volume', channel, level })
  }
  mute(channel: Channel, on = !this.muted(channel)) {
    this.set(`mute ${channel}`, on, { do: 'mute', channel, on })
  }
  /** Stays in the middle near it */
  setBalance(to: number) {
    const at = Math.abs(to - 0.5) < 0.02 ? 0.5 : to
    this.set('balance', at, { do: 'balance', to: at * 2 - 1 })
  }
  /** Nothing goes to the microphone or to everything at once. */
  move(app: string, to: Channel) {
    const sound = this.sounds.find((s) => s.key === app)
    if (to === 'mic' || to === 'master' || !sound || this.groupOf(sound) === to) return
    this.set(`app ${app}`, to, { do: 'move', app, to })
  }
  start() {
    void this.ask({ do: 'start' })
  }

  private async ask(wish: Wish) {
    const { ok, reason } = await this.send(wish)
    if (!ok) this.say(`${reason}.`)
    return ok
  }

  /** Shows it at once. Not every tiny movement is sent, but always the last one. */
  private set(what: string, value: number | boolean | string, wish: Wish) {
    this.own[what] = value
    const { timer, sent } = this.timers.get(what) ?? { sent: -Infinity }
    clearTimeout(timer)
    const forget = () => {
      delete this.own[what]
      this.timers.delete(what)
    }
    const send = () => {
      const mine = { timer: setTimeout(forget, OWN_FOR), sent: performance.now() }
      this.timers.set(what, mine)
      void this.ask(wish).then((ok) => {
        // It goes back to where it is, unless a finger has moved on
        if (ok || this.timers.get(what) !== mine) return
        clearTimeout(mine.timer)
        forget()
      })
    }
    const wait = EVERY - (performance.now() - sent)
    if (wait <= 0) send()
    else this.timers.set(what, { timer: setTimeout(send, wait), sent })
  }
}
