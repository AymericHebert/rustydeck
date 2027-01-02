// The words on the tile for the call in Discord.
import { expect, it } from 'vitest'
import { lasted, type Voice, words } from './voice.ts'

const voice = (more: Partial<Voice>): Voice => ({ state: 'ready', muted: false, deaf: false, call: null, last: null, ...more })
const call = { title: 'Den', server: 'Club', since: 1000, people: [] }

it('says how long a call has lasted, also when the clock of the iPad is behind', () => {
  expect(lasted(1000, 940_000)).toBe('0 min')
  expect(lasted(1000, 1_000_000 + 59 * 60_000)).toBe('59 min')
  expect(lasted(1000, 1_000_000 + 125 * 60_000)).toBe('2 h 5 min')
})

it('says where the call is, or what to do', () => {
  expect(words(voice({ call }), 1_060_000)).toEqual(['Den', 'Club · 1 min'])
  expect(words(voice({ call: { ...call, since: null } }), 0)).toEqual(['Den', 'Club'])
  expect(words(voice({ call: { ...call, title: 'Mira', server: '' } }), 1_060_000)).toEqual(['Mira', 'Private call · 1 min'])
  expect(words(voice({ call: { ...call, title: '', server: '' } }), 1_060_000)).toEqual(['Private call', '1 min'])
  expect(words(voice({}), 0)).toEqual(['Not in a call', 'Join a channel in Discord'])
  expect(words(voice({ state: 'closed', last: call }), 0)).toEqual(['Discord is closed', 'Open it on the PC'])
})
