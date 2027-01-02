// A pretend rustymix. Nothing here is real: it only moves, so that the concepts can be tried.
import type { Tone } from '../deck/deck.svelte.ts'

export interface Sound { id: string; name: string; icon: string; tone: Tone; active: boolean; in: string }
export interface Channel { id: string; name: string; tone: Tone; volume: number; muted: boolean; level: number }

const channel = (name: string, tone: Tone, volume: number): Channel => ({ id: name.toLowerCase(), name, tone, volume, muted: false, level: 0 })
const app = (name: string, icon: string, tone: Tone, where: string, active = false): Sound => ({ id: name.toLowerCase(), name, icon, tone, active, in: where })
export const MIC = 'mic'

class Mixer {
  channels = $state<Channel[]>([channel('Game', 'coral', 0.72), channel('Chat', 'blue', 0.9), channel('Media', 'violet', 0.45), channel('Aux', 'green', 0.6), channel('Mic', 'pink', 0.85)])
  master = $state<Channel>(channel('Master', 'teal', 0.8))
  apps = $state<Sound[]>([
    app('Hollow Peaks', 'sword', 'coral', 'game', true),
    app('Steam', 'steam-logo', 'plain', 'game'),
    app('Discord', 'discord-logo', 'indigo', 'chat', true),
    app('Spotify', 'spotify-logo', 'green', 'media', true),
    app('Zen Browser', 'globe', 'plain', 'media'),
    app('System sounds', 'speaker-high', 'plain', 'aux'),
    app('OBS Studio', 'broadcast', 'plain', 'aux'),
  ])
  /** 0 is all Game, 1 is all Chat. The wheel on the headset decides. */
  balance = $state(0.5)
  battery = 75
  running = $state(true)
  starting = $state(false)

  of(id: string) {
    return id === 'master' ? this.master : this.channels.find((c) => c.id === id)!
  }
  inside(id: string) {
    return this.apps.filter((a) => a.in === id)
  }
  move(app: string, to: string) {
    const found = this.apps.find((a) => a.id === app)
    if (!found || found.in === to || to === MIC) return
    found.in = to
    this.apps = [...this.apps.filter((a) => a !== found && a.id !== app), found]
  }
  open() {
    this.starting = true
    setTimeout(() => (this.starting = false, this.running = true), 1500)
  }

  start() {
    const levels = setInterval(() => {
      for (const c of this.channels) {
        const plays = c.id === MIC ? Math.sin(Date.now() / 1900) > 0 : this.apps.some((a) => a.active && a.in === c.id)
        const loud = plays && !c.muted ? 0.4 + Math.random() * 0.5 : 0
        c.level += (loud - c.level) * (loud > c.level ? 0.7 : 0.3)
      }
      this.master.level = this.master.muted ? 0 : Math.max(...this.channels.filter((c) => c.id !== MIC).map((c) => c.level * c.volume))
    }, 100)
    // Somebody turns the wheel now and then
    const wheel = setInterval(() => (this.balance = this.balance === 0.5 ? 0.32 : 0.5), 7000)
    return () => (clearInterval(levels), clearInterval(wheel))
  }
}
export const mixer = new Mixer()
