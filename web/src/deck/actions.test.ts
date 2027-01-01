import { expect, test } from 'vitest'
import { type Content, clip, deedOf, explain, joinKeys, keyGroups, menu, needsYes, splitKeys, suggest } from './actions.ts'

test('a new tile gets a fitting name and icon', () => {
  const label = (c: Content, program?: string) => suggest(c, program).label
  expect(label({ do: 'open', target: `${menu}Microsoft.Paint!App` }, 'Paint')).toBe('Paint')
  expect(suggest({ do: 'switch', program: 'mspaint.exe', open: `${menu}x` }, 'Paint').name).toBe('Go to Paint')
  expect(label({ do: 'switch', program: 'mspaint.exe' })).toBe('mspaint')
  expect(label({ do: 'open', target: 'https://www.youtube.com/watch?v=1' })).toBe('Youtube')
  expect(label({ do: 'open', target: 'C:\\Games\\chess.exe' })).toBe('chess.exe')
  expect(suggest({ do: 'open', target: 'C:\\Games\\' })).toMatchObject({ label: 'Games', icon: 'folder' })
  expect(label({ do: 'open', target: 'shell:Downloads' })).toBe('Downloads')
  expect(label({ do: 'system', what: 'lock' })).toBe('Lock PC')
  const two: Content = { do: 'macro', steps: [{ do: 'keys', keys: 'F5' }, { do: 'wait', ms: 500 }] }
  expect(suggest(two).name).toBe('2 things in a row')
  expect([...suggest({ do: 'text', text: '🦊'.repeat(99) }).label]).toHaveLength(24)
  expect(clip('a\n  b')).toBe('a b')
})

test('the form finds back what was chosen', () => {
  expect(deedOf({ do: 'open', target: `${menu}x` })).toBe('program')
  expect(deedOf({ do: 'open', target: 'HTTPS://example.com' })).toBe('website')
  expect(deedOf({ do: 'open', target: 'notepad.exe' })).toBe('file')
})

test('shortcuts can be taken apart and put together', () => {
  expect(splitKeys('shift+CTRL+k')).toEqual({ held: ['Ctrl', 'Shift'], key: 'K' })
  expect(splitKeys('Win')).toEqual({ held: ['Win'], key: '' })
  for (const key of keyGroups.flatMap(([, all]) => all)) expect(splitKeys(joinKeys(['Win', 'Ctrl'], key))).toEqual({ held: ['Ctrl', 'Win'], key })
})

test('an import shows everything that would happen, and no tricks', () => {
  const all: Content = { do: 'macro', steps: [{ do: 'open', target: 'cmd.exe', arguments: '/c del *' }, { do: 'text', text: 'one\ntwo' }, { do: 'keys', keys: 'Enter' }] }
  expect(explain(all)).toEqual(['Opens cmd.exe with “/c del *”', 'Types “one ↵ two”', 'Presses Enter'])
  // Turns the direction of the letters around, so that it looks like another file
  expect(explain({ do: 'open', target: 'photo\u202Egnp.exe' })[0]).toBe('Opens photo[U+202E]gnp.exe')
  expect(explain({ do: 'switch', program: 'a.exe', open: 'b.exe' })[0]).toContain('b.exe')
  expect(needsYes({ do: 'system', what: 'shut-down' })).toBe(true)
  expect(needsYes({ do: 'system', what: 'lock' })).toBe(false)
})
