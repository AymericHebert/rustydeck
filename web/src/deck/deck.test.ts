// Building pages: folders, sizes, templates, and what Undo brings back.
import { beforeEach, describe, expect, it } from 'vitest'
import { pc } from '../example/pretend.svelte.ts'
import { Deck, grids, mostInFolder, mostPages, type Size } from './deck.svelte.ts'
import { svg } from './icons.ts'
import { tidy } from './layout.ts'
import { build, templates } from './templates.ts'
import { harmless, inspect } from './transfer.ts'
import { standard } from './wallpapers.ts'

let deck: Deck
const text = () => JSON.stringify(deck.saved)
const fits = () =>
  deck.pages.every((p) => {
    const grid = grids[p.size ?? 'normal']
    const all = p.tiles.map((t) => t.id).sort().join()
    return tidy(p.wide, grid.wide) && tidy(p.tall, grid.tall) && [p.wide, p.tall].every((l) => Object.keys(l).sort().join() === all)
  })

beforeEach(() => {
  deck = new Deck(pc)
  deck.load({ pages: [build(templates[0]!).page], wallpaper: standard })
})

describe('templates', () => {
  it.each(templates)('$name fits, and everything in it exists', (template) => {
    const { page, actions } = build(template)
    deck.addPages([page], actions)
    expect(fits()).toBe(true)
    for (const tile of page.tiles) {
      expect(svg(tile.icon), tile.icon).toBeDefined()
      for (const id of Object.values(tile.does)) expect(actions[id], tile.label).toBeDefined()
    }
    for (const size of ['small', 'normal'] as Size[]) {
      expect(deck.setSize(size), size).toBe(true)
      expect(fits()).toBe(true)
    }
  })
})

describe('tiles', () => {
  it('fills a page, and then says that it is full', () => {
    for (let i = 0; i < 40; i++) expect(deck.add({ kind: 'button' }), `${i}`).toBe(true)
    expect(deck.hasRoom('button')).toBe(false)
    const before = text()
    expect(deck.add({ kind: 'button' })).toBe(false)
    expect(deck.setSize('large')).toBe(false)
    expect(text()).toBe(before)
    expect(deck.setSize('small')).toBe(true)
    expect(deck.hasRoom('slider')).toBe(true)
    expect(fits()).toBe(true)
  })

  it('goes into a folder and out again', () => {
    deck.add({ kind: 'folder', label: 'Box', inside: [] })
    const folder = () => deck.pages[0]!.tiles.find((t) => t.kind === 'folder')!
    for (let i = 0; i < mostInFolder; i++) {
      deck.add({ kind: 'button', label: `${i}` })
      expect(deck.foldersFor(deck.tile!)).toHaveLength(1)
      deck.moveInto(folder())
    }
    expect(fits()).toBe(true)
    deck.add({ kind: 'button' })
    expect(deck.foldersFor(deck.tile!), 'it is full').toHaveLength(0)
    deck.openFolder = folder().id
    expect(deck.hasRoom('button')).toBe(false)
    deck.reorder(folder().inside![0]!.id, 2)
    expect(folder().inside!.map((t) => t.label).join('')).toBe('120345678')
    deck.choose(folder().inside![0]!.id)
    expect(deck.takeOut()).toBe(true)
    expect(deck.tile!.label).toBe('1')
    expect(folder().inside).toHaveLength(mostInFolder - 1)
    expect(fits()).toBe(true)
    deck.undo()
    expect(folder().inside).toHaveLength(mostInFolder)
  })

  it('gets a new action each time, so that Undo brings the old one back', () => {
    deck.add({ kind: 'button' }, { content: { do: 'keys', keys: 'F5' }, name: 'Press F5' })
    const old = deck.tile!.does.tap!
    deck.setDeed(deck.tile!, 'tap', { do: 'system', what: 'restart' }, 'Restart')
    expect(deck.actions[deck.tile!.does.tap!]).toMatchObject({ name: 'Restart', confirm: true })
    deck.undo()
    expect(deck.tile!.does.tap).toBe(old)
    expect(deck.content(old)).toEqual({ do: 'keys', keys: 'F5' })
  })
})

describe('pages', () => {
  it('can be copied, moved and removed, but one always stays', () => {
    const first = deck.pages[0]!.id
    deck.removePage()
    expect(deck.pages).toHaveLength(1)
    deck.duplicatePage()
    expect(deck.page).toBe(1)
    deck.movePage(-1)
    expect(deck.pages[1]!.id).toBe(first)
    expect(deck.page).toBe(0)
    while (deck.pages.length < mostPages) expect(deck.duplicatePage()).toBe(true)
    expect(deck.duplicatePage()).toBe(false)
  })

  it('shows the page where Undo changed something', () => {
    deck.duplicatePage()
    deck.add({ kind: 'button' })
    deck.go(0)
    deck.undo()
    expect(deck.page).toBe(1)
    expect(deck.current!.tiles).toHaveLength(0)
  })
})

it('an imported page shows what it does, or does nothing at all', () => {
  const { page, actions } = build(templates.find((t) => t.name === 'Writing')!)
  const paste = inspect(page, actions).find((t) => t.label === 'Paste')!
  expect(paste.does).toEqual([{ gesture: 'Tap', lines: ['Presses Ctrl+V'] }, { gesture: 'Hold', lines: ['Presses Win+V'] }])
  expect(inspect(harmless([page])[0]!, actions)).toEqual([])
  expect(inspect(page, {})[0]!.does[0]!.lines).toEqual(['Something unknown'])
})
