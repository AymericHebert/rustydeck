import { describe, expect, it } from 'vitest'
import { Deck } from './deck.svelte.ts'
import { arrange, freeSpot, pack, tidy } from './layout.ts'
import * as plans from './plans.ts'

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

describe.each(Object.entries(plans))('the %s pages', (_name, plan) => {
  it.each(['desk', 'game'] as const)('%s fits sideways and upright, with an empty place to hold', (page) => {
    const tall = pack(plan[page], plan.tall)
    expect(tidy(plan[page], plan.wide)).toBe(true)
    expect(tall && tidy(tall, plan.tall)).toBe(true)
    expect(freeSpot(Object.values(plan[page]), 1, 1, plan.wide)).not.toBeNull()
    expect(freeSpot(Object.values(tall!), 1, 1, plan.tall)).not.toBeNull()
  })
})

describe('editing', () => {
  it('undoes one change at a time', () => {
    const deck = new Deck(plans.glass)
    const before = JSON.stringify(deck.pages)
    expect(deck.resize('discord', 2, 2)).toBe(true)
    expect(deck.add(deck.pages[0]!.tiles[0])).toBe(false)
    deck.remove('steam')
    expect(tidy(deck.pages[0]!.wide, plans.glass.wide)).toBe(true)
    deck.undo()
    expect(deck.pages[0]!.tiles.some((t) => t.id === 'steam')).toBe(true)
    deck.undo()
    expect(JSON.stringify(deck.pages)).toBe(before)
    expect(deck.canUndo).toBe(false)
  })
})
