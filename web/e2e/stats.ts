// The four designs for PC stats, in every size that could be too small for them.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { allGauges, type Gauge, type Look, looks, title } from '../src/deck/gauges.ts'
import { pack } from '../src/deck/layout.ts'
import { tones } from '../src/deck/tones.ts'
import { Ipad, looksRight, pair, sideways } from './ipad.ts'
import { folder, openBrowser, pretend, pretendArgus, start, step, stop } from './program.ts'

await start()
await stop()

/** Each design on a page of its own, with as much as there is, in every size and colour that could be too small for it */
const sizes: [string, Gauge[], number, number][] = [
  ['full', allGauges, 4, 2], ['square', allGauges, 2, 2], ['warm', ['cpu-temperature', 'cpu'], 2, 2], ['strip', allGauges, 2, 1], ['small', allGauges, 1, 1],
  ['two', ['gpu', 'gpu-temperature'], 1, 1], ['long', allGauges, 3, 1], ['high', allGauges, 2, 3], ['memory', ['memory', 'gpu-memory'], 2, 1], ['thin', allGauges, 1, 2], ['one', ['memory'], 1, 1],
]
const designs = Object.entries(looks).map(([look, name]) => {
  const wide = pack(Object.fromEntries(sizes.map(([id, , w, h], i) => [id, { x: 0, y: i * 5, w, h }])), { cols: 8, rows: 5 })!
  const tall = pack(Object.fromEntries(sizes.map(([id, , w, h], i) => [id, { x: 0, y: i * 5, w, h }])), { cols: 6, rows: 7 })!
  assert.ok(wide && tall, 'they fit')
  const tiles = sizes.map(([id, shown], i) => ({
    id, kind: 'stat', label: title(shown, look as Look), icon: 'cpu', tone: tones[(i * 2 + 1) % tones.length], does: {}, gauges: shown, look,
    ...((id === 'two' || id === 'strip') && { background: 'colour' }), ...(id === 'memory' && { graph: false }),
  }))
  return { id: `design-${look}`, name, icon: 'pulse', tiles, wide, tall }
})
const file = join(folder, 'deck.json')
const deck = JSON.parse(readFileSync(file, 'utf8'))
writeFileSync(file, JSON.stringify({ ...deck, pages: [...deck.pages, ...designs] }))
if (pretend) pretendArgus(93)

await start()
const browser = await openBrowser()
const errors: string[] = []
try {
  const pc = await (await browser.newContext({ viewport: { width: 1600, height: 950 } })).newPage()
  const touch = await browser.newContext({ viewport: sideways, hasTouch: true, ignoreHTTPSErrors: true })
  touch.on('weberror', (e) => errors.push(String(e.error())))
  const ipad = await Ipad.open(touch, 'Start')
  await pair(pc, ipad.page)

  if (pretend) {
    // It takes a moment until Argus has answered
    await ipad.button('Duo').click()
    await ipad.tile('warm', 'Duo').getByText('93°C').waitFor()
  }
  for (const { name } of designs)
    await step(`${name} looks right in every size`, async () => {
      await ipad.button(name).click()
      await ipad.tile('one', name).getByText(/^\d+(\.\d)?GB$/).first().waitFor()
      await looksRight(ipad, [name], 'stats')
    })

  if (pretend)
    await step('a hot temperature is red, and one that is fine has no colour of its own', async () => {
      await ipad.button('Rings').click()
      const colour = (id: string, ring: string) => ipad.tile(id, 'Rings').locator(ring).first().evaluate((r) => getComputedStyle(r).stroke)
      const named = (name: string) => ipad.page.evaluate((n) => { const i = document.querySelector('.app')!.appendChild(document.createElement('i')); i.style.color = `var(--${n})`; const { color } = getComputedStyle(i); i.remove(); return color }, name)
      assert.equal(await colour('warm', '.full'), await named('red'))
      assert.equal(await colour('square', '.stat-ring:nth-child(2) .inner.full'), await named('soft'))
    })
  assert.deepEqual(errors, [])
  console.log('all good')
} finally {
  await browser.close()
  await stop()
}
