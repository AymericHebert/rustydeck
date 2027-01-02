// What the editor needs from the PC beside the live connection. Matches `src/edit.rs`. Every failure is an Error with words for the owner.
import { SvelteMap } from 'svelte/reactivity'
import type { Action, Content } from './actions.ts'
import type { Page } from './deck.svelte.ts'

export interface Program { id: string; name: string; /** Such as `notepad.exe` */ file?: string }

const AGAIN = 3000

export class Tools {
  private pictures = new SvelteMap<string, { url: string; blob: Blob }>()
  private asked = new Set<string>()
  private known: Promise<Program[]> | undefined

  /** `key` proves that this iPad is paired. The PC's own browser needs none. */
  constructor(private readonly key: () => string | undefined) {}

  private async ask(path: string, more: RequestInit = {}) {
    const key = this.key()
    const headers = { ...more.headers, ...(key && { authorization: `Bearer ${key}` }) }
    let reply
    try {
      reply = await fetch(path, { ...more, headers })
    } catch {
      throw new Error('The PC does not answer.')
    }
    if (!reply.ok) throw new Error(reply.status === 413 ? 'This is too large.' : (await reply.text()) || 'This did not work.')
    return reply
  }
  private post(path: string, body: object) {
    return this.ask(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  }

  // ---- pictures

  /** Where a picture can be shown from. Nothing until it has arrived. */
  url(id: string) {
    return this.from(`/api/picture/${id}`)
  }
  /** The picture of somebody in the call. */
  face(face: string) {
    return this.from(`/api/face/${face}`)
  }

  /** The icon of an app in rustymix. */
  app(key: string) {
    return this.from(`/api/app/${encodeURIComponent(key)}`)
  }

  private from(path: string) {
    const url = this.pictures.get(path)?.url
    if (!url && !this.asked.has(path)) {
      this.asked.add(path)
      void this.load(path)
    }
    return url
  }

  private async load(path: string) {
    let reply
    try {
      const key = this.key()
      reply = await fetch(path, { headers: key ? { authorization: `Bearer ${key}` } : {} })
      if (reply.ok) this.keep(path, await reply.blob())
    } catch {
      // No connection just now. A picture that isn't there any more is another matter
      setTimeout(() => this.load(path), AGAIN)
    }
  }

  /** The cover of a song. It isn't kept: the next song has another one. */
  async cover(id: string): Promise<Blob> {
    return (await this.ask(`/api/cover/${id}`)).blob()
  }

  private keep(path: string, blob: Blob) {
    this.asked.add(path)
    if (!this.pictures.has(path)) this.pictures.set(path, { url: URL.createObjectURL(blob), blob })
  }

  async addPicture(blob: Blob): Promise<string> {
    const { id } = await (await this.ask('/api/edit/picture', { method: 'POST', body: blob })).json()
    this.keep(`/api/picture/${id}`, blob)
    return id
  }

  /** For exporting. Nothing if the PC has lost it. */
  async picture(id: string): Promise<Blob | undefined> {
    const path = `/api/picture/${id}`
    return this.pictures.get(path)?.blob ?? this.ask(path).then((r) => r.blob(), () => undefined)
  }

  // ---- programs

  programs() {
    this.known ??= this.ask('/api/edit/programs').then((r) => r.json())
    this.known.catch(() => (this.known = undefined))
    return this.known
  }
  /** Looks again, for a program that was installed just now. */
  forgetPrograms() {
    this.known = undefined
  }
  /** The programs that have a window just now. */
  async openPrograms(): Promise<{ file: string; title: string }[]> {
    return (await this.ask('/api/edit/open-programs')).json()
  }
  async programPicture(id: string) {
    return (await this.ask(`/api/edit/program-picture?id=${encodeURIComponent(id)}`)).blob()
  }

  // ---- the rest

  check(content: Content) {
    return this.post('/api/edit/check', content).then(() => {})
  }
  /** Opens a small window on the PC, and waits for the keys. Nothing if the owner closed it. */
  async recordShortcut(): Promise<string | null> {
    return (await (await this.post('/api/edit/record', {})).json()).text
  }
  async choose(folder: boolean): Promise<string | null> {
    return (await (await this.post('/api/edit/choose', { folder })).json()).text
  }
  async import(file: Blob): Promise<{ pages: Page[]; actions: Record<string, Action> }> {
    return (await this.ask('/api/edit/import', { method: 'POST', body: file })).json()
  }
}
