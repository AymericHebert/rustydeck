// What the program says about itself and the iPads. Matches `pc` in `src/server.rs`.
import type { Wallpaper } from '../deck/deck.svelte.ts'
import type { Voice } from '../deck/voice.ts'

interface Link { url: string; qr: string }
export interface Device { id: string; name: string; connected: boolean; lastSeen: number }
interface Info {
  version: string
  setup: Link | null
  pair: Link | null
  code: { digits: string | null; seconds: number } | null
  devices: Device[]
  needCertificate: Device[]
  publicNetworks: string[]
  problems: string[]
  wallpaper: Wallpaper
  discord: { state: Voice['state']; application: string; problem: string | null }
}

const EVERY = 1000

export class Computer {
  info = $state.raw<Info | null>(null)
  /** The program doesn't answer */
  gone = $state(false)
  adding = $state(false)
  problem = $state('')
  /** The iPads that were there when adding began. Another one means that it worked. */
  private before = $state.raw<string[]>([])

  get added() {
    return this.adding ? this.info?.devices.find((d) => !this.before.includes(d.id)) : undefined
  }

  start() {
    const timer = setInterval(() => this.refresh(), EVERY)
    return () => clearInterval(timer)
  }

  async refresh() {
    try {
      const reply = await fetch('/api/pc')
      if (!reply.ok) throw new Error(await reply.text())
      this.info = await reply.json()
      this.gone = false
    } catch {
      this.gone = true
    }
  }

  private async send(path: string, body?: object, method = 'POST') {
    this.problem = ''
    try {
      const reply = await fetch(`/api/pc/${path}`, {
        method,
        ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      })
      if (!reply.ok) this.problem = await reply.text()
    } catch {
      this.gone = true
    }
    await this.refresh()
  }

  async add() {
    if (!this.info) await this.refresh()
    this.before = this.info?.devices.map((d) => d.id) ?? []
    await this.send('code')
    this.adding = true
  }
  async stopAdding() {
    this.adding = false
    if (location.hash) history.replaceState(null, '', location.pathname)
    await this.send('code', undefined, 'DELETE')
  }
  remove(id: string) {
    return this.send('remove', { id })
  }
  connectDiscord(application: string) {
    return this.send('discord', { application })
  }
  forgetDiscord() {
    return this.send('discord', undefined, 'DELETE')
  }
  setWallpaper(wallpaper: Wallpaper) {
    return this.send('wallpaper', wallpaper)
  }
}
