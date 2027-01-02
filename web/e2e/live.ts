// What the PC tells the iPad: the music, how busy it is, and which program is in front.
import assert from 'node:assert/strict'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { type Gauge, gauges } from '../src/deck/gauges.ts'
import { tones } from '../src/deck/tones.ts'
import { pack } from '../src/deck/layout.ts'
import { Ipad, looksRight, pair, side, sideways, talk } from './ipad.ts'
import { done, folder, openBrowser, pictures, pretend, pretendArgus, start, step, stop } from './program.ts'

// A page with the music and the stats in every shape, on top of the starter pages
await start()
await stop()
const file = join(folder, 'deck.json')
const saved = () => JSON.parse(readFileSync(file, 'utf8'))
{
  const deck = saved()
  const shapes: [string, string, number, number, number, number][] = [
    ['wide', 'media', 0, 0, 4, 2], ['square', 'media', 4, 0, 2, 2], ['strip', 'media', 6, 0, 2, 1], ['high', 'media', 6, 1, 2, 3],
    ['long', 'media', 0, 2, 3, 1], ['middle', 'media', 3, 2, 3, 2],
    ['cpu', 'stat', 0, 3, 1, 1], ['memory', 'stat', 1, 3, 1, 1], ['download', 'stat', 2, 3, 1, 1], ['gpu', 'stat', 0, 4, 2, 1], ['gpu-memory', 'stat', 2, 4, 2, 1], ['upload', 'stat', 4, 4, 1, 1], ['gpu-temperature', 'stat', 5, 4, 1, 1],
  ]
  const wide = Object.fromEntries(shapes.map(([id, , x, y, w, h]) => [id, { x, y, w, h }]))
  const tiles = shapes.map(([id, kind]) => ({ id, kind, label: kind === 'media' ? 'Now playing' : gauges[id as Gauge].name, icon: 'pulse', tone: 'blue', does: {}, // As version 3 had it: one number for each tile
    ...(kind === 'stat' && { gauge: id, graph: id !== 'upload' }) }))
  // Upright has less room, so these two are smaller there
  const tall = pack({ ...wide, middle: { x: 3, y: 2, w: 2, h: 2 }, long: { x: 0, y: 2, w: 2, h: 1 } }, { cols: 6, rows: 7 })
  assert.ok(tall)
  deck.pages.push({ id: 'shapes', name: 'Shapes', icon: 'star', tiles, wide, tall })
  deck.version = 3
  writeFileSync(file, JSON.stringify(deck))
}
if (pretend) pretendArgus(54)

await start()
const browser = await openBrowser()
const errors: string[] = []
try {
  const context = await browser.newContext({ viewport: { width: 1600, height: 950 } })
  context.on('weberror', (e) => errors.push(String(e.error())))
  const pc = await context.newPage()
  pc.setDefaultTimeout(12_000)
  const touch = await browser.newContext({ viewport: sideways, hasTouch: true, ignoreHTTPSErrors: true })
  touch.on('weberror', (e) => errors.push(String(e.error())))
  touch.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_CONNECTION|status of 401/.test(m.text()) && errors.push(m.text()))
  const ipad = await Ipad.open(touch, 'Start')
  const { page } = ipad
  await pair(pc, page)
  const key = new URL(page.url()).hash.slice(5)
  const on = (id: string) => ipad.tile(id, 'Shapes')
  const until = async (what: string, fits: () => boolean | Promise<boolean>, ms = 8000) => {
    for (const begin = Date.now(); !(await fits()); await page.waitForTimeout(50)) assert.ok(Date.now() - begin < ms, `${what} did not happen`)
  }
  const shows = (name: string) => until(`the page ${name}`, async () => (await ipad.shown()) === name)
  const inFront = (program: string) => writeFileSync(join(folder, 'pretend-front'), program)

  await step('nobody hears anything of the PC without asking, and a stranger hears nothing at all', async () => {
    const strange = await talk(page, [{ type: 'watch', gauges: ['cpu'], media: true }, { type: 'media', n: 1, what: 'next' }])
    assert.deepEqual(strange.answers, [])
    const { answers } = await talk(page, [{ type: 'hello', key }])
    assert.ok(answers.every((a) => !['stats', 'media', 'front'].includes(a.type)))
    assert.equal(await page.evaluate(() => fetch(`/api/cover/${'0'.repeat(32)}`).then((r) => r.status)), 401)
  })

  await step('the stats arrive, each on its tile', async () => {
    await ipad.button('Shapes').click()
    await on('cpu').getByText(/^\d+%$/).waitFor()
    await on('memory').getByText(/^\d+(\.\d)?GB$/).waitFor()
    if (!pretend) return
    await on('gpu-memory').getByText('3.0GB').waitFor()
    await on('download').getByText('84Mbps').waitFor()
    await until('the graph', () => on('cpu').locator('.graph .over').evaluate((line) => line.getAttribute('d')!.split('L').length > 2))
    assert.equal(await on('upload').locator('.graph').count(), 0, 'only the number')
  })

  if (pretend) {
    await step('the song, its cover and its time', async () => {
      const card = on('wide')
      await card.getByText('Midnight Circuit').waitFor()
      await card.getByText('3:34').waitFor()
      await until('the cover', () => card.locator('.cover img').evaluate((i: HTMLImageElement) => i.naturalWidth === 192))
      const before = await ipad.value(card.getByRole('slider'))
      assert.ok(before >= 14 && before < 40, `${before}`)
    })

    await step('music in every shape, and stats in every size, look right', async () => {
      for (let i = 0; i < 6; i++) await page.waitForTimeout(1000)
      await looksRight(ipad, ['Shapes'], 'live')
    })

    await step('the buttons and the seek bar move the music, also while the PC is locked', async () => {
      const lock = join(folder, 'pretend-locked')
      writeFileSync(lock, '')
      const card = on('wide')
      const press = async (name: string) => ipad.press(await ipad.middle(card.getByRole('button', { name })))
      await press('Pause')
      await card.getByRole('button', { name: 'Play' }).waitFor()
      await page.waitForTimeout(2000)
      assert.equal(await card.getByRole('button', { name: 'Play' }).count(), 1, 'it stays paused')
      const bar = card.getByRole('slider')
      const width = (await ipad.box(card.locator('[data-track]'))).width
      const before = await ipad.value(bar)
      const count = done().length
      await ipad.drag([await ipad.middle(bar)], width / 4, 0, { steps: 20 })
      await until('the jump', () => done().length > count)
      assert.match(done().at(-1)!, /^music Seek/)
      assert.equal(done().length, count + 1, 'once, when the finger let go')
      const after = await ipad.value(bar)
      // A bit less than a quarter: a drag only counts after the first few pixels
      assert.ok(after - before > 17 && after - before < 28, `${before} became ${after}`)
      assert.equal(await ipad.shown(), 'Shapes', 'the finger moved the song, and not the page')
      await press('Next')
      await card.getByText('A much longer title').waitFor()
      await page.waitForTimeout(700)
      await page.screenshot({ path: `${pictures}/live-long-title.png` })
      await press('Previous')
      await card.getByText('Midnight Circuit').waitFor()
      await press('Play')
      rmSync(lock)
    })

    await step('when nothing plays, the tile says so', async () => {
      const silence = join(folder, 'pretend-silence')
      writeFileSync(silence, '')
      await on('strip').getByText('Nothing is playing').waitFor()
      await ipad.settled()
      await page.screenshot({ path: `${pictures}/live-silence.png` })
      rmSync(silence)
      await on('strip').getByText('Midnight Circuit').waitFor()
    })
  }

  // ---- in the PC's window

  const panel = pc.locator('.panel')
  const dialog = pc.getByRole('dialog')
  const inSide = (name: string) => side(pc).getByRole('button', { name, exact: true })
  const template = async (name: string) => {
    await inSide('Add a page').click()
    await dialog.getByRole('button', { name: new RegExp(`^${name}`) }).click()
    await panel.getByRole('heading', { name: 'Page', exact: true }).waitFor()
  }

  await step('a page with stats comes ready-made, with what this PC tells', async () => {
    await inSide('Shapes').click()
    await template('PC stats')
    await until('saving', () => saved().pages.length === 4)
    const shown = saved().pages[3].tiles.flatMap((t: { gauges: string[] }) => t.gauges)
    assert.ok(['cpu', 'memory', 'download'].every((g) => shown.includes(g)), shown)
    if (!pretend) return console.log(`    this PC tells ${shown}`)
    assert.equal(saved().pages[3].tiles.length, 5)
    // From the pretend Argus
    await pc.locator('[data-tile=cp]').getByText('54°C').waitFor()
    await pc.screenshot({ path: `${pictures}/live-stats-page.png` })
    await ipad.button('PC stats').click()
    await looksRight(ipad, ['PC stats'], 'live')
  })

  await step('a stat shows other numbers in another design', async () => {
    await pc.locator('section.page:not([inert]) [data-tile=cp]').click()
    const set = (name: string) => panel.getByRole('button', { name, exact: true })
    const tile = () => saved().pages[3].tiles.find((t: any) => t.id === 'cp')
    // GitHub's PC tells no temperature
    const first: string[] = tile().gauges
    await set('Memory').click()
    await until('one more number', () => String(tile().gauges) === String([...first, 'memory']))
    await pc.screenshot({ path: `${pictures}/live-stat-panel.png` })
    const wide = await panel.evaluate((p) => [p, ...p.querySelectorAll('button')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))
    assert.deepEqual(wide, [], 'everything fits in the panel')
    await set('CPU usage').click()
    if (first.includes('cpu-temperature')) await set('CPU temp').click()
    await set('Memory').click()
    await set('Only numbers').click()
    await until('only the memory, as at least one stays', () => String(tile().gauges) === 'memory' && tile().label === 'Memory' && tile().tone === 'violet' && tile().graph === false)
    await set('Rings').click()
    await set('Download').click()
    await until('another design', () => tile().look === 'rings' && tile().label === 'This PC' && String(tile().gauges) === 'memory,download')
    if (pretend) {
      await set('GPU temp').click()
      await set('Same colour').click()
      await until('no warning', () => tile().heat === false)
      await set('Warns when hot').click()
    }
    await set('Duo').click()
    await until('the way back', () => !('look' in tile()) && !('heat' in tile()))
  })

  await step('every colour can be chosen, and is saved', async () => {
    for (const tone of tones) {
      await panel.getByRole('button', { name: tone, exact: true }).click()
      await until(tone, () => saved().pages[3].tiles.some((t: any) => t.id === 'cp' && t.tone === tone))
    }
    await pc.screenshot({ path: `${pictures}/live-colours.png` })
  })

  await step('the music in three shapes', async () => {
    await template('Empty')
    await inSide('Now playing').click()
    const shape = async (name: string, w: number, h: number) => {
      await panel.getByRole('button', { name, exact: true }).click()
      await until(name, () => saved().pages.some((p: any) => p.name === 'New page' && p.tiles.some((t: any) => p.wide[t.id].w === w && p.wide[t.id].h === h)))
    }
    await shape('Strip', 2, 1)
    await shape('Square', 2, 2)
    await pc.screenshot({ path: `${pictures}/live-music-panel.png` })
    await shape('Wide', 4, 2)
    const groove = pc.locator('section.page:not([inert]) .music [data-track]')
    // Nothing plays on GitHub's PC
    if (pretend) assert.equal(await groove.evaluate((line: HTMLElement) => line.offsetHeight), 6, 'as thin as on the iPad')
  })

  await step('a program is linked to a page', async () => {
    for (let i = 0; i < 2; i++) await pc.keyboard.press('Escape')
    await panel.getByLabel('Name').fill('Game')
    await panel.getByRole('button', { name: 'Add a program…' }).click()
    if (pretend) {
      await dialog.getByText('Diablo IV.exe').waitFor()
      await pc.screenshot({ path: `${pictures}/live-link.png` })
      await dialog.getByRole('button', { name: /^Diablo IV/ }).click()
      await panel.getByRole('button', { name: 'Add a program…' }).click()
    }
    await dialog.getByLabel('Or type the name of its file').fill('notepad.exe')
    await dialog.getByRole('button', { name: 'Add', exact: true }).click()
    await panel.getByText('notepad.exe').waitFor()
    await until('saving', () => saved().pages.some((p: any) => p.programs?.includes('notepad.exe')))
    await pc.screenshot({ path: `${pictures}/live-linked.png` })
    await page.locator('nav').getByRole('button', { name: 'Stay on this page' }).waitFor()
  })

  if (pretend) {
    const lock = page.locator('nav').getByRole('button', { name: 'Stay on this page' })

    await step('its page comes up by itself, and goes away again', async () => {
      await ipad.button('Start').click()
      await shows('Start')
      inFront('zen.exe')
      await page.waitForTimeout(1200)
      assert.equal(await ipad.shown(), 'Start')
      inFront('diablo iv.exe')
      await shows('Game')
      await page.screenshot({ path: `${pictures}/live-game.png` })
      inFront('zen.exe')
      await shows('Start')
      const { answers } = await talk(page, [{ type: 'hello', key }])
      const told = answers.find((a) => a.type === 'front')!
      assert.deepEqual(Object.keys(told).sort(), ['n', 'page', 'type'])
      assert.ok(!/diablo|zen\.exe|notepad\.exe/i.test(JSON.stringify(answers)), 'an iPad never hears the name of a program')
    })

    await step('a swipe wins until another program comes, and the lock keeps the page', async () => {
      inFront('Diablo IV.exe')
      await shows('Game')
      await ipad.button('Shortcuts').click()
      await page.waitForTimeout(1200)
      assert.equal(await ipad.shown(), 'Shortcuts')
      inFront('zen.exe')
      await page.waitForTimeout(1200)
      assert.equal(await ipad.shown(), 'Shortcuts')

      await lock.click()
      await page.getByText('This page stays').waitFor()
      await ipad.settled()
      await page.screenshot({ path: `${pictures}/live-locked-page.png` })
      inFront('notepad.exe')
      await page.waitForTimeout(1200)
      assert.equal(await ipad.shown(), 'Shortcuts')
      await ipad.button('Start').click()
      await shows('Start')
      await page.reload()
      await page.locator('nav [aria-label="Stay on this page"][aria-pressed=true]').waitFor()
      await page.waitForTimeout(600)
      assert.notEqual(await ipad.shown(), 'Game', 'the lock is still there after opening it again')
      await lock.click()
      await shows('Game')
      await page.waitForTimeout(300)
    })

    await step('nothing of all this is in the log', async () => {
      const log = readFileSync(join(folder, 'rustydeck.log'), 'utf8')
      assert.match(log, /temperature comes from Argus/)
      assert.ok(!/diablo|zen\.exe|notepad|midnight|lanterns/i.test(log), log)
    })
  } else {
    await step('a real program brings up its page', async () => {
      await ipad.button('Start').click()
      await ipad.press(await ipad.middle(ipad.tile('no')))
      await shows('Game')
      // The page is there, so the next program comes from another tile
      await ipad.button('Start').click()
      await shows('Start')
    })
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await stop()
}
console.log('all good')
