// A pretend PC. Nothing here is real: it only moves, so that the deck can be tried.
import type { Outcome, Pc, Tile } from '../deck/deck.svelte.ts'
import { describe, MINUTE } from '../deck/gauges.ts'
import { allChannels, type Faders, Mix, type Sound, type Wish } from '../deck/mixer.svelte.ts'
import type { Command, Player } from '../deck/player.svelte.ts'
import copper from './covers/copper.svg'
import signal from './covers/signal.svg'
import tide from './covers/tide.svg'
import { failing } from './plan.ts'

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

const plays = (key: string, name: string, group: string, playing = true): Sound => ({ key, name, group, playing, icon: false })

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
  // ---- rustymix
  private faders: Faders = {
    groups: [0.72, 0.9, 0.45, 0.6].map((volume) => ({ volume, muted: false })),
    mic: { volume: 0.85, muted: false },
    master: { volume: 0.8, muted: false },
    balance: 0,
    wheel: false,
    headset: { level: 75, charging: false },
  }
  private sounds = [
    plays('cs2.exe', 'Counter-Strike 2', 'Game'), plays('steam.exe', 'Steam', 'Game', false), plays('discord.exe', 'Discord', 'Chat'),
    plays('spotify.exe', 'Spotify', 'Media'), plays('zen.exe', 'Zen Browser', 'Media', false), plays('system', 'System sounds', 'Aux', false),
  ]
  private loud = [0, 0, 0, 0, 0]
  readonly mix = new Mix((wish) => this.wishes(wish), () => {})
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

  private async wishes(wish: Wish): Promise<Outcome> {
    if (wish.do === 'volume' || wish.do === 'mute') {
      const place = allChannels.indexOf(wish.channel)
      const fader = this.faders.groups[place] ?? (wish.channel === 'mic' ? this.faders.mic : this.faders.master)
      if (wish.do === 'volume') fader.volume = wish.level
      else fader.muted = wish.on
    } else if (wish.do === 'balance') this.faders.balance = wish.to
    else if (wish.do === 'move') this.sounds = this.sounds.map((s) => (s.key === wish.app ? { ...s, group: wish.to } : s))
    this.tell()
    return { ok: true }
  }
  private tell() {
    this.mix.receive({ state: 'ready', startable: true, faders: structuredClone(this.faders) })
    this.mix.play(this.sounds)
  }

  private flip(tile: string) {
    if (tile === 'light') this.light.on = !this.light.on
    else if (tile === 'quiet') this.quiet = !this.quiet
    else this.mix.mute(tile === 'mic' ? 'mic' : 'master')
  }

  isOn({ id, channel }: Tile) {
    if (id === 'light') return this.light.on
    if (id === 'quiet') return this.quiet
    return !this.mix.muted(channel ?? (id === 'mic' ? 'mic' : 'master'))
  }

  iconWhenOff({ id }: Tile) {
    return id === 'mic' ? 'microphone-slash' : undefined
  }

  value({ id, channel }: Tile) {
    return id === 'light' ? this.light.level : this.mix.volume(channel ?? 'master')
  }

  setValue({ id, channel }: Tile, value: number) {
    if (id === 'light') this.light = { on: true, level: value }
    else this.mix.setVolume(channel ?? 'master', value)
  }

  /** These tiles have the names of what they measure. */
  measured({ id }: Tile) {
    const past = this.stats[id as Gauge]
    const about = gauges[id as Gauge]
    return [describe(id, { ...about, part: about.name, what: 'Usage', icon: 'pulse', tone: 'plain' }, past, { value: Math.round(past.at(-1)!) })]
  }

  readonly player: Player = pretendPlayer(this)

  start() {
    this.tell()
    const levels = setInterval(() => {
      this.loud = this.loud.map((level, i) => {
        const silent = (i === 2 && !this.playing) || (i === 4 && Math.sin(Date.now() / 1900) < 0)
        const loud = silent ? 0 : [0.55, 0.35, 0.7, 0.12, 0.45][i]! + Math.random() * 0.3
        return level + (loud - level) * (loud > level ? 0.7 : 0.3)
      })
      const after = this.loud.map((level, i) => level * this.mix.volume(allChannels[i]!))
      this.mix.hear([...after, Math.max(...after.slice(0, 4))])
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
