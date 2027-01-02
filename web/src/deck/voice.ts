// The voice call in Discord. Matches `src/discord/`.
import type { Tone } from './deck.svelte.ts'

export interface Person {
  id: string
  name: string
  /** Where the PC has the picture */
  face: string | null
  me: boolean
  muted: boolean
  deaf: boolean
  talking: boolean
  live: boolean
  /** In percent */
  volume: number
}
export interface Voice {
  state: 'off' | 'asking' | 'closed' | 'ready'
  muted: boolean
  deaf: boolean
  call: { title: string; server: string; since: number | null; people: Person[] } | null
  last: { title: string; server: string } | null
}
export type Wish = { do: 'mute' | 'deafen'; on: boolean } | { do: 'leave' | 'join' } | { do: 'loud'; person: string; volume: number }

/** Discord goes up to twice as loud. */
export const loudest = 200

const colours: Tone[] = ['coral', 'blue', 'violet', 'green', 'pink', 'teal']
/** Always the same for the same person. */
export const colour = (p: Person) => colours[Number(p.id.slice(-4)) % colours.length]!

export const initial = (p: Person) => [...p.name.trim()][0]?.toUpperCase() ?? '?'

export function lasted(since: number, now: number) {
  const minutes = Math.max(0, Math.floor((now / 1000 - since) / 60))
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** The two lines of words on the tile. */
export function words(voice: Voice, now: number): [string, string] {
  if (voice.state === 'off') return ['Discord', 'Connect it on the PC, in the settings']
  if (voice.state === 'asking') return ['Discord', 'Say yes in Discord on the PC']
  if (voice.state === 'closed') return ['Discord is closed', 'Open it on the PC']
  const { call, last } = voice
  if (!call) return ['Not in a call', last ? [last.title, last.server].filter(Boolean).join(' · ') : 'Join a channel in Discord']
  const where = call.server || (call.title ? 'Private call' : '')
  return [call.title || 'Private call', [where, call.since === null ? '' : lasted(call.since, now)].filter(Boolean).join(' · ')]
}
