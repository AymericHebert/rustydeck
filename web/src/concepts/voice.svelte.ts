// A pretend voice call. Nobody here is real.
import type { Tone } from '../deck/deck.svelte.ts'

export interface Person { id: string; name: string; icon: string; tone: Tone; muted: boolean; deaf: boolean; live?: string; volume: number; talking: boolean }

class Voice {
  channel = 'Evening squad'
  server = 'Raccoon Club'
  joined = $state(true)
  seconds = $state(2534)
  muted = $state(false)
  deaf = $state(false)
  others = $state<Person[]>([
    { id: 'mira', name: 'Mira', icon: 'cat', tone: 'coral', muted: false, deaf: false, volume: 0.8, talking: true },
    { id: 'juno', name: 'Juno', icon: 'ghost', tone: 'violet', muted: false, deaf: false, live: 'Hollow Peaks', volume: 0.65, talking: false },
    { id: 'tobi', name: 'Tobi', icon: 'robot', tone: 'blue', muted: true, deaf: false, volume: 0.5, talking: false },
    { id: 'oskar', name: 'Oskar', icon: 'fish-simple', tone: 'teal', muted: true, deaf: true, volume: 0.9, talking: false },
  ])
  talking = $state(false)

  get me(): Person {
    return { id: 'me', name: 'You', icon: 'alien', tone: 'pink', muted: this.muted || this.deaf, deaf: this.deaf, volume: 1, talking: this.talking && !this.muted && !this.deaf }
  }
  get people() {
    return this.joined ? [...this.others, this.me] : this.others
  }
  get live() {
    return this.others.filter((p) => p.live)
  }

  // As Discord does it: deafening also mutes, and speaking again also lets you hear again
  mute() {
    if (this.deaf) this.deaf = this.muted = false
    else this.muted = !this.muted
  }

  start() {
    const talk = setInterval(() => {
      for (const p of this.others) p.talking = !p.muted && Math.random() < (p.talking ? 0.7 : 0.25)
      this.talking = Math.random() < (this.talking ? 0.6 : 0.2)
    }, 900)
    const clock = setInterval(() => this.joined && this.seconds++, 1000)
    return () => (clearInterval(talk), clearInterval(clock))
  }
}
export const voice = new Voice()
