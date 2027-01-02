// Building pages: folders, sizes, templates, and what Undo brings back.
import { beforeEach, describe, expect, it } from 'vitest'
import { pc } from '../example/pretend.svelte.ts'
import { Deck, grids, mostInFolder, mostPages, type Size } from '../deck/deck.svelte.ts'
import { svg } from '../deck/icons.ts'
import { tidy } from '../deck/layout.ts'
import type { Tools } from '../deck/tools.svelte.ts'
import { onlyShows } from './desk.svelte.ts'
import { build, type Found, look, templates } from './templates.ts'
import { harmless, inspect } from './transfer.ts'
import { usual } from '../deck/gauges.ts'
import { standard } from '../deck/wallpapers.ts'

let deck: Deck
const template = (name: string) => templates.find((t) => t.name === name)!
const all: Found = { zen: { id: 'Z' }, spotify: { id: 'S', picture: 'p' }, discord: { id: 'D' }, steam: { id: 'T' }, battlenet: { id: 'B' } }
const text = () => JSON.stringify(deck.saved)
const fits = () =>
  deck.pages.every((p) => {
    const grid = grids[p.size ?? 'normal']
    const all = p.tiles.map((t) => t.id).sort().join()
    return tidy(p.wide, grid.wide) && tidy(p.tall, grid.tall) && [p.wide, p.tall].every((l) => Object.keys(l).sort().join() === all)
  })

beforeEach(() => {
  deck = new Deck(pc)
  deck.load({ pages: [build(template('Empty')).page], wallpaper: standard, theme: 'system', hold: 3, limits: usual })
})

describe('templates', () => {
  it.each(templates.flatMap((t) => [{ ...t, found: all, on: 'with every program' }, { ...t, found: {}, on: 'with none' }]))('$name fits $on, and everything in it exists', ({ found, ...template }) => {
    const { page, actions } = build(template, found)
    deck.addPages([page], actions)
    expect(fits()).toBe(true)
    for (const tile of page.tiles.flatMap((t) => [t, ...(t.inside ?? [])])) {
      expect(svg(tile.icon), tile.icon).toBeDefined()
      for (const id of Object.values(tile.does)) expect(actions[id], tile.label).toBeDefined()
      expect(tile.kind === 'folder' || onlyShows(tile) || Object.keys(tile.does).length, tile.label).toBeTruthy()
    }
    for (const tile of page.tiles) expect(tile.inside?.length ?? 0).toBeLessThanOrEqual(mostInFolder)
    expect(JSON.stringify(actions)).not.toContain('app:')
    for (const size of ['small', 'normal'] as Size[]) {
      expect(deck.setSize(size), size).toBe(true)
      expect(fits()).toBe(true)
    }
  })

  const does = (name: string, found: Found, label: string) => {
    const { page, actions } = build(template(name), found)
    const tile = page.tiles.find((t) => t.label === label)
    return tile && { ...tile, does: Object.fromEntries(Object.entries(tile.does).map(([gesture, id]) => [gesture, actions[id]])) }
  }

  it('the decks use the programs of this PC', () => {
    const open = 'shell:AppsFolder\\Z'
    expect(does('Desktop Deck', all, 'New tab')!.does.tap).toMatchObject({ name: 'New tab', steps: [{ do: 'switch', program: 'zen.exe', open }, { do: 'keys', keys: 'Ctrl+T' }] })
    expect(does('Desktop Deck', all, 'Spotify')).toMatchObject({ picture: 'p', does: { tap: { name: 'Go to Spotify' } } })
    expect(does('Gaming Deck', all, 'Steam')!.does.hold).toMatchObject({ target: 'steam://open/bigpicture' })
    expect(does('Gaming Deck', { steam: { id: 'T' } }, 'Discord')).toBeUndefined()
    expect(does('Gaming Deck', { steam: { id: 'T' } }, 'Game on')!.does.tap).toMatchObject({ steps: [{ do: 'wait' }, { do: 'open', target: 'steam://open/games' }] })
  })

  it('finds them in the Start menu, and says what is missing', async () => {
    const tools = {
      programs: async () => [{ id: 'a', name: 'Steam Support Center' }, { id: 'b', name: 'Steam' }, { id: 'c', name: 'Discord', file: 'Update.exe' }],
      programPicture: async () => { throw new Error('none') },
    } as unknown as Tools
    expect(await look(template('Gaming Deck'), tools)).toEqual({ found: { steam: { id: 'b' }, discord: { id: 'c' } }, missing: ['Battle.net'] })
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
    deck.movePage(0)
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
    deck.go(0)
    deck.redo()
    expect(deck.page).toBe(1)
    expect(deck.current!.tiles).toHaveLength(1)
  })

  it('Redo is over after another change', () => {
    deck.add({ kind: 'button', label: 'A' })
    deck.undo()
    expect(deck.canRedo).toBe(true)
    deck.setTheme('dark')
    expect(deck.canRedo).toBe(false)
    deck.undo()
    expect(deck.theme).toBe('system')
  })

  it('a copied tile goes to another page, with its size and what it does', () => {
    deck.add({ kind: 'button', label: 'A' }, { content: { do: 'keys', keys: 'F5' }, name: 'F5' })
    const first = deck.tile!
    deck.resize(first.id, 2, 2)
    deck.copy(deck.tile!)
    deck.duplicatePage()
    deck.addPages([build(template('Empty')).page])
    expect(deck.paste()).toBe(true)
    expect(deck.tile!.id).not.toBe(first.id)
    expect(deck.tile!.does).toEqual(first.does)
    expect(deck.current!.wide[deck.tile!.id]).toMatchObject({ w: 2, h: 2 })
  })

  it('arrows move a tile, or change its size', () => {
    deck.add({ kind: 'button' })
    const spot = () => deck.current!.wide[deck.tile!.id]
    expect(deck.nudge(-1, 0)).toBe(false)
    expect(deck.nudge(1, 0)).toBe(true)
    expect(deck.nudge(0, 1, true)).toBe(true)
    expect(spot()).toEqual({ x: 1, y: 0, w: 1, h: 2 })
    deck.undo()
    expect(spot()).toEqual({ x: 1, y: 0, w: 1, h: 1 })
  })
})

describe('programs that bring up a page', () => {
  it('belong to one page each, also after a copy or an import', () => {
    deck.linkProgram('Game.exe')
    deck.linkProgram('game.EXE')
    expect(deck.current!.programs).toEqual(['Game.exe'])
    deck.duplicatePage()
    expect(deck.current!.programs).toBeUndefined()
    deck.linkProgram('game.exe')
    expect(deck.pages.map((p) => p.programs)).toEqual([undefined, ['game.exe']])
    deck.addPages([{ ...build(template('Empty')).page, programs: ['GAME.exe', 'other.exe'] }])
    expect(deck.current!.programs).toEqual(['other.exe'])
    deck.unlinkProgram('other.exe')
    expect(deck.current!.programs).toBeUndefined()
    deck.undo()
    expect(deck.current!.programs).toEqual(['other.exe'])
    expect(harmless([deck.current!])[0]).not.toHaveProperty('programs')
  })
})

it('a stat that the PC does not tell is left out', () => {
  const gauges = (without: Parameters<typeof build>[2]) => build(template('PC stats'), {}, without).page.tiles.map((t) => t.gauges)
  expect(gauges([])[0]).toEqual(['cpu', 'cpu-temperature'])
  expect(gauges(['cpu-temperature'])[0]).toEqual(['cpu'])
  expect(gauges(['download', 'upload'])).toHaveLength(4)
})

it('a new tile takes the first size with room', () => {
  const add = () => deck.add({ kind: 'media' }, undefined, [[4, 2], [2, 2], [2, 1]])
  const size = () => { const { w, h } = deck.current!.wide[deck.tile!.id]!; return `${w}x${h}` }
  const sizes = new Set<string>()
  while (add()) sizes.add(size())
  expect([...sizes]).toEqual(['4x2', '2x2', '2x1'])
  expect(fits()).toBe(true)
})

it('an imported page shows what it does, or does nothing at all', () => {
  const { page, actions } = build(template('Writing'))
  const paste = inspect(page, actions).find((t) => t.label === 'Paste')!
  expect(paste.does).toEqual([{ gesture: 'Tap', lines: ['Presses Ctrl+V'] }, { gesture: 'Hold', lines: ['Presses Win+V'] }])
  expect(inspect(harmless([page])[0]!, actions)).toEqual([])
  expect(inspect(page, {})[0]!.does[0]!.lines).toEqual(['Something unknown'])
})
