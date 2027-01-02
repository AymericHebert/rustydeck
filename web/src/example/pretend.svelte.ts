// A pretend PC. Nothing here is real: it only moves, so that the deck can be tried.
import type { Outcome, Pc, Tile, Tone } from '../deck/deck.svelte.ts'
import { describe, MINUTE } from '../deck/gauges.ts'
import type { Command, Player } from '../deck/player.svelte.ts'
import copper from './covers/copper.svg'
import signal from './covers/signal.svg'
import tide from './covers/tide.svg'
import { failing } from './plan.ts'

export const MIC = 4

export const tracks = [
  { title: 'Low Tide', artist: 'Marble Arcade', cover: tide, length: 214 },
  { title: 'Copper Wire', artist: 'The Night Ferry', cover: copper, length: 187 },
  { title: 'Slow Signal', artist: 'Ada Vance', cover: signal, length: 251 },
]

export const gauges = {
  cpu: { name: 'CPU', unit: '%', max: 100, usual: 24, swing: 14 },
  gpu: { name: 'GPU', unit: '%', max: 100, usual: 71, swing: 16 },
  temperature: { name: 'GPU temp', unit: '°C', max: 100, usual: 63, swing: 3 },
  memory: { name: 'Memory', unit: 'GB', max: 32, usual: 17, swing: 1 },
  frames: { name: 'Frames', unit: 'fps', max: 240, usual: 168, swing: 22 },
}
export type Gauge = keyof typeof gauges

export interface Channel { name: string; tone: Tone; volume: number; muted: boolean; level: number; apps: string[] }

const clamp = (v: number, low = 0, high = 1) => Math.min(high, Math.max(low, v))
const wander = (from: number, { usual, swing, max }: (typeof gauges)[Gauge]) =>
  clamp(from + (usual - from) * 0.15 + (Math.random() - 0.5) * swing, 0, max)

function history(gauge: (typeof gauges)[Gauge]) {
  const values = [gauge.usual]
  while (values.length < MINUTE) values.push(wander(values.at(-1)!, gauge))
  return values
}

class Pretend implements Pc {
  playing = $state(true)
  track = $state(0)
  position = $state(71)
  stats = $state.raw(Object.fromEntries(Object.entries(gauges).map(([id, g]) => [id, history(g)])) as Record<Gauge, number[]>)
  channels = $state<Channel[]>([
    { name: 'Game', tone: 'coral', volume: 0.72, muted: false, level: 0, apps: ['Cs2', 'Steam'] },
    { name: 'Chat', tone: 'blue', volume: 0.9, muted: false, level: 0, apps: ['Discord'] },
    { name: 'Media', tone: 'violet', volume: 0.45, muted: false, level: 0, apps: ['Spotify', 'Firefox'] },
    { name: 'Aux', tone: 'green', volume: 0.6, muted: false, level: 0, apps: ['System sounds'] },
    { name: 'Mic', tone: 'pink', volume: 0.85, muted: false, level: 0, apps: [] },
  ])
  master = $state<Channel>({ name: 'Master', tone: 'plain', volume: 0.8, muted: false, level: 0, apps: [] })
  /** 0 is all Game, 1 is all Chat. */
  chatmix = $state(0.5)
  battery = 64
  light = $state({ on: true, level: 0.6 })
  quiet = $state(false)

  get song() {
    return tracks[this.track]!
  }

  skip(by: number) {
    this.track = (this.track + by + tracks.length) % tracks.length
    this.position = 0
  }

  async run(action: string): Promise<Outcome> {
    if (action.startsWith('flip ')) {
      this.flip(action.slice(5))
      return { ok: true }
    }
    if (action === 'Next song') this.skip(1)
    if (action === 'Previous song') this.skip(-1)
    await new Promise((done) => setTimeout(done, 450))
    return action === failing.action ? { ok: false, reason: failing.reason } : { ok: true }
  }

  private channelOf(tile: string) {
    const place = { game: 0, chat: 1, mic: MIC }[tile]
    return place === undefined ? this.master : this.channels[place]!
  }

  private flip(tile: string) {
    if (tile === 'light') this.light.on = !this.light.on
    else if (tile === 'quiet') this.quiet = !this.quiet
    else this.channelOf(tile).muted = !this.channelOf(tile).muted
  }

  isOn({ id }: Tile) {
    if (id === 'light') return this.light.on
    if (id === 'quiet') return this.quiet
    return !this.channelOf(id).muted
  }

  iconWhenOff({ id }: Tile) {
    return id === 'mic' ? 'microphone-slash' : undefined
  }

  value({ id }: Tile) {
    return id === 'light' ? this.light.level : this.channelOf(id).volume
  }

  setValue({ id }: Tile, value: number) {
    if (id === 'light') this.light = { on: true, level: value }
    else this.channelOf(id).volume = value
  }

  /** These tiles have the names of what they measure. */
  measured({ id }: Tile) {
    const past = this.stats[id as Gauge]
    const about = gauges[id as Gauge]
    return [describe(id, { ...about, part: about.name, what: 'Usage', icon: 'pulse', tone: 'plain' }, past, { value: Math.round(past.at(-1)!) })]
  }

  readonly player: Player = pretendPlayer(this)

  start() {
    const levels = setInterval(() => {
      for (const [i, channel] of this.channels.entries()) {
        const silent = channel.muted || (i === 2 && !this.playing) || (i === MIC && Math.sin(Date.now() / 1900) < 0)
        const loud = silent ? 0 : [0.55, 0.35, 0.7, 0.12, 0.45][i]! + Math.random() * 0.3
        channel.level += (loud - channel.level) * (loud > channel.level ? 0.7 : 0.3)
      }
      this.master.level = this.master.muted ? 0 : Math.max(...this.channels.slice(0, MIC).map((c) => c.level * c.volume))
    }, 100)
    const seconds = setInterval(() => {
      if (this.playing && ++this.position >= this.song.length) this.skip(1)
      this.stats = Object.fromEntries(
        Object.entries(this.stats).map(([id, old]) => [id, [...old.slice(1), wander(old.at(-1)!, gauges[id as Gauge])]]),
      ) as Record<Gauge, number[]>
    }, 1000)
    return () => {
      clearInterval(levels)
      clearInterval(seconds)
    }
  }
}

function pretendPlayer(pc: Pretend): Player {
  const can = { toggle: true, next: true, previous: true, seek: true }
  return {
    get song() {
      return { ...pc.song, playing: pc.playing, can }
    },
    get cover() {
      return pc.song.cover
    },
    position: () => pc.position,
    async do(command: Command) {
      if (command.what === 'seek') pc.position = command.to
      else if (command.what === 'next' || command.what === 'previous') pc.skip(command.what === 'next' ? 1 : -1)
      else pc.playing = command.what === 'play'
      return { ok: true }
    },
  }
}

export const pc = new Pretend()
