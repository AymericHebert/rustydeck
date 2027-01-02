import { describe, expect, it } from 'vitest'
import { pages } from '../example/plan.ts'
import { pc } from '../example/pretend.svelte.ts'
import { Deck, tall, wide } from './deck.svelte.ts'
import { arrange, freeSpot, tidy } from './layout.ts'
import { usual } from './gauges.ts'
import { standard } from './wallpapers.ts'

const grid = { cols: 4, rows: 2 }
const one = (x: number, y: number) => ({ x, y, w: 1, h: 1 })

describe('moving tiles', () => {
  it('pushes what is in the way to the nearest free place', () => {
    const moved = arrange({ a: one(0, 0), b: one(1, 0), c: one(2, 0) }, 'a', one(1, 0), grid)
    expect(moved).toEqual({ a: one(1, 0), b: one(0, 0), c: one(2, 0) })
  })
  it('refuses when there is no room, or outside the page', () => {
    const full = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`t${i}`, one(i % 4, Math.floor(i / 4))]))
    expect(arrange(full, 't0', { x: 0, y: 0, w: 2, h: 1 }, grid)).toBeNull()
    expect(arrange({ a: one(0, 0) }, 'a', one(4, 0), grid)).toBeNull()
    expect(freeSpot(Object.values(full), 1, 1, grid)).toBeNull()
  })
})

describe('the example pages', () => {
  it.each(pages)('$name fits sideways and upright, with an empty place to hold', (page) => {
    expect(tidy(page.wide, wide)).toBe(true)
    expect(tidy(page.tall, tall)).toBe(true)
    expect(Object.keys(page.tall).length).toBe(page.tiles.length)
    expect(freeSpot(Object.values(page.wide), 1, 1, wide)).not.toBeNull()
    expect(freeSpot(Object.values(page.tall), 1, 1, tall)).not.toBeNull()
  })
})

describe('editing', () => {
  it('undoes one change at a time', () => {
    const deck = new Deck(pc)
    deck.load({ pages: structuredClone(pages), wallpaper: standard, theme: 'system', hold: 3, limits: usual })
    const before = JSON.stringify(deck.saved)
    expect(deck.resize('discord', 2, 2)).toBe(true)
    expect(deck.duplicate(deck.pages[0]!.tiles[0]!)).toBe(false)
    deck.remove('steam')
    expect(tidy(deck.pages[0]!.wide, wide)).toBe(true)
    deck.undo()
    expect(deck.pages[0]!.tiles.some((t) => t.id === 'steam')).toBe(true)
    deck.undo()
    expect(JSON.stringify(deck.saved)).toBe(before)
    expect(deck.canUndo).toBe(false)
  })
})
