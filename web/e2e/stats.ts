// The four designs for PC stats, in every size that could be too small for them.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { allGauges, type Gauge, type Look, looks, title } from '../src/deck/gauges.ts'
import { pack } from '../src/deck/layout.ts'
import { tones } from '../src/deck/tones.ts'
import { Ipad, looksRight, pair, side, sideways } from './ipad.ts'
import { folder, openBrowser, pictures, pretend, pretendArgus, start, step, stop } from './program.ts'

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
  await step('the limits are changed in Settings, and the iPad follows', async () => {
    const limits = () => JSON.parse(readFileSync(file, 'utf8')).limits
    const saved = async (wanted: string) => {
      for (let i = 0; JSON.stringify(limits()) !== wanted; i++) assert.ok(i < 80, `${JSON.stringify(limits())} is not ${wanted}`), await pc.waitForTimeout(50)
    }
    await side(pc).getByRole('button', { name: 'Settings', exact: true }).click()
    const field = (name: string) => pc.getByLabel(name, { exact: true })
    const type = async (name: string, value: string) => {
      await field(name).fill(value)
      await field(name).press('Enter')
    }
    const heat = (wanted: string) => ipad.tile('warm', 'Rings').locator(`.full[data-heat=${wanted}]`).waitFor()
    await ipad.button('Rings').click()
    await type('CPU: red from', '99')
    await saved('{"cpu":[75,99],"gpu":[75,85]}')
    if (pretend) await heat('warm')
    await type('CPU: orange from', '95')
    await saved('{"cpu":[95,99],"gpu":[75,85]}')
    if (pretend) await heat('fine')
    await type('GPU: red from', '60')
    await saved('{"cpu":[95,99],"gpu":[59,60]}')
    assert.equal(await field('GPU: orange from').inputValue(), '59')
    await type('GPU: orange from', '')
    assert.equal(await field('GPU: orange from').inputValue(), '59', 'nothing is no limit')
    await pc.locator('section[aria-label="When a temperature is hot"]').scrollIntoViewIfNeeded()
    await pc.screenshot({ path: `${pictures}/stats-settings.png` })
    await side(pc).getByRole('button', { name: 'Rings', exact: true }).click()
    await pc.locator('main header').getByRole('button', { name: 'Undo', exact: true }).click()
    await saved('{"cpu":[95,99],"gpu":[75,85]}')
  })
  await step('Settings and iPads fit in a window of any width', async () => {
    const around = { width: 1600, height: 950 }
    for (const view of ['Settings', 'iPads']) {
      await side(pc).getByRole('button', { name: new RegExp(`^${view}`) }).click()
      for (const width of [2000, 1600, 1300, 1082, 960, 860, 700, 600]) {
        await pc.setViewportSize({ width, height: 950 })
        await pc.waitForTimeout(60)
        const out = await pc.locator('.view').evaluate((view) => {
          const sticksOut = [...view.querySelectorAll('.card, .group')].flatMap((card) => {
            const edge = card.getBoundingClientRect().right - parseFloat(getComputedStyle(card).paddingRight) + 5
            return [...card.querySelectorAll('button, label, input, h3, h4, p, table, .miniature, .ends')].filter((e) => e.getBoundingClientRect().right > edge).map((e) => e.className || e.tagName)
          })
          return [...sticksOut, ...(view.scrollWidth > view.clientWidth ? ['the view'] : []), ...(document.body.scrollWidth > innerWidth ? ['the window'] : [])]
        })
        assert.deepEqual(out, [], `${view}, ${width} wide`)
        if (view === 'Settings' && [2000, 1082, 700].includes(width)) {
          await pc.setViewportSize({ width, height: 1250 })
          await pc.waitForTimeout(100)
          await pc.screenshot({ path: `${pictures}/settings-${width}.png` })
          await pc.emulateMedia({ colorScheme: 'dark' })
          await pc.screenshot({ path: `${pictures}/settings-${width}-dark.png` })
          await pc.emulateMedia({ colorScheme: 'light' })
        }
      }
    }
    await side(pc).getByRole('button', { name: 'Start', exact: true }).click()
    await pc.setViewportSize({ width: 700, height: 950 })
    assert.ok(await pc.evaluate(() => { document.body.scrollLeft = 999; return document.body.scrollLeft }) >= 150, 'the editor can be scrolled to its right end')
    await pc.setViewportSize(around)
  })
  assert.deepEqual(errors, [])
  console.log('all good')
} finally {
  await browser.close()
  await stop()
}
