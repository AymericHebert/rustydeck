// Five pages: one for each design, and one to change a card.
import type { Page, Tone } from '../deck/deck.svelte.ts'
import { type Card, type Group, type Look } from './machine.svelte.ts'
import { button, type Concept, note, page, widget } from './plan.ts'

const gpu: Group = { title: 'GPU', shows: ['gpu.load', 'gpu.temp'] }
const cpu: Group = { title: 'CPU', shows: ['cpu.load', 'cpu.temp'] }
const ram: Group = { title: 'Memory', shows: ['ram'] }
const made = (id: string, card: Card): Concept => ({ ...widget(id, 'machine', card.groups.map((g) => g.title).join(', ')), card })
const card = (id: string, look: Look, tone: Tone, ...groups: Group[]) => made(id, { look, groups, tone, heat: true })
const more = {
  ze: button('browser', 'Browser', 'globe'),
  sm: button('steam', 'Steam', 'steam-logo'),
  di: button('discord', 'Discord', 'discord-logo', 'blue'),
  ca: button('shot', 'Screenshot', 'camera'),
}
const mine = (id: string): Concept => widget(id, 'own', 'Your card')

export const pages: Page[] = [
  page('Duo', 'cpu', {
    ...more,
    no: note('Duo', 'Usage is large, with its last minute below. The temperature sits beside it and turns orange, then red.', []),
    a: card('a', 'duo', 'green', { title: 'GPU', shows: ['gpu.load', 'gpu.temp', 'gpu.memory'] }),
    b: card('b', 'duo', 'blue', cpu),
    c: card('c', 'duo', 'green', gpu),
    d: card('d', 'duo', 'violet', ram),
    e: card('e', 'duo', 'blue', cpu),
    f: card('f', 'duo', 'green', gpu),
  }, [
    'a a b b no no vo ck',
    'a a b b no no vo ze',
    'c c d d e f sm di',
    'ca lo .. .. .. .. .. ..',
  ]),
  page('Rings', 'timer', {
    ...more,
    no: note('Rings', 'The outer ring is usage, the inner one is temperature. Easy to read from far away.', []),
    a: card('a', 'rings', 'green', gpu, cpu, ram),
    b: card('b', 'rings', 'green', { title: 'GPU', shows: ['gpu.load', 'gpu.temp'] }),
    c: card('c', 'rings', 'blue', cpu, gpu),
    e: card('e', 'rings', 'blue', cpu),
    f: card('f', 'rings', 'green', gpu),
  }, [
    'a a a a no no vo ck',
    'a a a a no no vo ze',
    'b b c c e f sm di',
    'b b ca lo .. .. .. ..',
  ]),
  page('Bars', 'list-numbers', {
    ...more,
    no: note('Bars', 'A list. Shows the most on one card, from two lines up to eight.', []),
    a: card('a', 'bars', 'green', { title: 'GPU', shows: ['gpu.load', 'gpu.temp', 'gpu.memory', 'gpu.power'] }),
    b: card('b', 'bars', 'blue', { title: 'CPU', shows: ['cpu.load', 'cpu.temp', 'cpu.speed'] }),
    c: card('c', 'bars', 'violet', { title: 'This PC', shows: ['cpu.load', 'cpu.temp', 'gpu.load', 'gpu.temp', 'ram', 'gpu.memory', 'down', 'disk'] }),
    d: card('d', 'bars', 'green', gpu),
  }, [
    'a a b b no no vo ck',
    'a a b b no no vo ze',
    'c c c c d d sm di',
    'c c c c ca lo .. ..',
  ]),
  page('Lines', 'pulse', {
    ...more,
    no: note('Lines', 'The last minute of each number, one above the other, with its lowest and highest.', []),
    a: card('a', 'lines', 'green', { title: 'GPU', shows: ['gpu.load', 'gpu.temp', 'gpu.power'] }),
    b: card('b', 'lines', 'blue', cpu),
    c: card('c', 'lines', 'teal', { title: 'Network', shows: ['down', 'up'] }),
    d: card('d', 'lines', 'green', gpu),
  }, [
    'a a a a no no vo ck',
    'a a a a no no vo ze',
    'b b d d c c sm di',
    'b b ca lo .. .. .. ..',
  ]),
  page('Try it', 'sliders-horizontal', {
    a: mine('big'), b: mine('flat'), c: mine('small'), e: mine('wide'),
    op: widget('options', 'options', 'Options'),
  }, [
    'a a b b op op op op',
    'a a c .. op op op op',
    'e e e e op op op op',
    'e e e e op op op op',
  ]),
]
