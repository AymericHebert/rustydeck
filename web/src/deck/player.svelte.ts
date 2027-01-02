// What plays on the PC. Matches `src/media.rs`.
import type { Outcome } from './deck.svelte.ts'

/** The only things that can be asked of the music. */
export type Command = { what: 'play' | 'pause' | 'next' | 'previous' } | { what: 'seek'; to: number }

export interface Song {
  title: string
  artist: string
  playing: boolean
  /** In seconds. Missing for a live stream */
  length: number | null
  can: { toggle: boolean; next: boolean; previous: boolean; seek: boolean }
}

/** The real one below, or the pretend one of the example page. */
export interface Player {
  /** `null` if nothing plays, and nothing while it is unknown */
  readonly song: Song | null | undefined
  /** Where the cover can be shown from */
  readonly cover: string | undefined
  /** In seconds, at this moment */
  position(): number
  do(command: Command): Promise<Outcome>
}

interface Told extends Song { position: number; rate: number; cover: string | null; framed: boolean }

/** The music program needs a moment before the PC hears of a change. Until then, the PC's news is old. */
const OWN_FOR = 1500
const NEAR = 3

export class RemotePlayer implements Player {
  private told = $state.raw<Told | null | undefined>()
  private at = 0
  private shown = $state.raw<{ id: string; url: string } | null>(null)
  /** What was asked just now, until the PC says the same */
  private asked: { title: string; until: number; playing?: boolean; position?: number } | null = null
  private late: ReturnType<typeof setTimeout> | undefined

  constructor(
    private readonly send: (command: Command) => Promise<Outcome>,
    /** Fetches a cover, ready to show */
    private readonly fetch: (id: string, framed: boolean) => Promise<string | undefined>,
  ) {}

  get song() {
    return this.told
  }

  get cover() {
    return this.shown?.url
  }

  position() {
    const { told } = this
    if (!told) return 0
    const passed = told.playing ? ((performance.now() - this.at) / 1000) * told.rate : 0
    return Math.min(told.position + passed, told.length ?? Infinity)
  }

  receive(news: Told | null) {
    clearTimeout(this.late)
    const { asked } = this
    const now = performance.now()
    if (news && asked && asked.title === news.title && now < asked.until) {
      const agrees =
        (asked.playing === undefined || asked.playing === news.playing) &&
        (asked.position === undefined || Math.abs(asked.position - news.position) < NEAR)
      if (!agrees) {
        // If the PC still says so later, it is right after all
        const wait = asked.until - now
        this.late = setTimeout(() => this.receive(news.playing ? { ...news, position: news.position + (wait / 1000) * news.rate } : news), wait)
        return
      }
    }
    this.asked = null
    this.set(news)
    void this.showCover(news)
  }

  private set(told: Told | null) {
    this.at = performance.now()
    this.told = told
  }

  async do(command: Command): Promise<Outcome> {
    const { told } = this
    if (told && command.what !== 'next' && command.what !== 'previous') {
      const change = command.what === 'seek' ? { position: command.to } : { playing: command.what === 'play' }
      this.asked = { ...this.asked, title: told.title, until: performance.now() + OWN_FOR, ...change }
      this.set({ ...told, position: this.position(), ...change })
    }
    const outcome = await this.send(command)
    if (!outcome.ok && told && this.asked) {
      this.asked = null
      this.set({ ...told, position: this.told?.position ?? 0 })
    }
    return outcome
  }

  private async showCover(news: Told | null) {
    const id = news?.cover ?? null
    if (id === (this.shown?.id ?? null)) return
    const url = id ? await this.fetch(id, news!.framed) : undefined
    // Another song may have come meanwhile
    if ((this.told?.cover ?? null) !== id) return url && URL.revokeObjectURL(url)
    const old = this.shown?.url
    this.shown = id && url ? { id, url } : null
    if (old) setTimeout(() => URL.revokeObjectURL(old), 1000)
  }
}
