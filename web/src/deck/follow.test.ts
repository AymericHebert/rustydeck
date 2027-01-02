import { beforeEach, expect, test } from 'vitest'
import { Follow } from './follow.ts'

let follow: Follow
let page: string
let n = 0
/** Another program comes to the front. */
function front(linked: string | null) {
  follow.told(++n, linked)
  move()
}
const move = () => (page = follow.next(page) ?? page)
function turn(to: string) {
  page = to
  follow.turned()
  move()
}

beforeEach(() => {
  follow = new Follow()
  page = 'desk'
})

test('a program brings up its page, and after it the deck goes back', () => {
  front(null)
  expect(page).toBe('desk')
  front('game')
  expect(page).toBe('game')
  front('browser')
  expect(page).toBe('browser')
  front(null)
  expect(page, 'to where it was before all of them').toBe('desk')
  front(null)
  expect(page).toBe('desk')
})

test('changing the page by hand wins, until another program comes', () => {
  front('game')
  turn('music')
  expect(page).toBe('music')
  follow.told(n, 'game')
  move()
  expect(page, 'the same news again, after a lost connection').toBe('music')
  front(null)
  expect(page, 'the owner chose this one').toBe('music')
  front('game')
  expect(page).toBe('game')
  front(null)
  expect(page).toBe('music')
})

test('the lock keeps the page, and unlocking goes where the PC is', () => {
  follow.lock(true)
  front('game')
  expect(page).toBe('desk')
  turn('music')
  expect(page).toBe('music')
  follow.lock(false)
  move()
  expect(page).toBe('game')
  follow.lock(true)
  front(null)
  expect(page).toBe('game')
  follow.lock(false)
  move()
  expect(page).toBe('music')
})

test('a page that is linked while its program is in front comes up', () => {
  front(null)
  follow.told(n, 'game')
  move()
  expect(page).toBe('game')
})
