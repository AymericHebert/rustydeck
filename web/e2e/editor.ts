// Building pages: on the iPad, and in the PC's browser. With own pictures, wallpapers, and pages in a file.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { keyGroups } from '../src/deck/actions.ts'
import { Ipad, looksRight, pair, sideways, talk } from './ipad.ts'
import { done, folder, home, openBrowser, pictures, pretend, start, step, stop } from './program.ts'

await start()
const browser = await openBrowser()
const errors: string[] = []
async function open(hasTouch = true) {
  const context = await browser.newContext({ viewport: sideways, hasTouch, ignoreHTTPSErrors: true, acceptDownloads: true })
  context.on('weberror', (e) => errors.push(String(e.error())))
  context.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_CONNECTION|status of 40[134]/.test(m.text()) && errors.push(m.text()))
  return context
}

const saved = () => JSON.parse(readFileSync(join(folder, 'deck.json'), 'utf8'))
const kept = () => readdirSync(join(folder, 'pictures'))

/** A photo as large as one from a camera, with something to see in it. */
const photo = (page: Page, width: number, height: number, hue: number) =>
  page.evaluate(({ width, height, hue }) => {
    const canvas = Object.assign(document.createElement('canvas'), { width, height })
    const c = canvas.getContext('2d')!
    for (let i = 0; i < 400; i++) {
      c.fillStyle = `hsl(${hue + (i % 50)} 60% ${20 + (i % 60)}%)`
      c.beginPath()
      c.arc((i * 7919) % width, (i * 104729) % height, width / 9, 0, 7)
      c.fill()
    }
    return canvas.toDataURL('image/jpeg', 0.9).split(',')[1]!
  }, { width, height, hue }).then((text) => ({ name: 'holiday.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(text, 'base64') }))

/** Waits until the PC has saved something that fits. */
async function until(fits: () => boolean, what: string) {
  for (let i = 0; i < 100; i++) {
    if (fits()) return
    await new Promise((r) => setTimeout(r, 50))
  }
  assert.fail(`not saved: ${what}`)
}

try {
  const pc = await (await browser.newContext({ viewport: { width: 1100, height: 900 } })).newPage()
  pc.setDefaultTimeout(8000)
  const ipad = await Ipad.open(await open(), 'Start')
  const { page } = ipad
  await pair(pc, page)
  const key = new URL(page.url()).hash.slice(5)
  const sheet = page.locator('.sheet')
  const dialog = page.getByRole('dialog')
  const inSheet = (name: string | RegExp) => sheet.getByRole('button', { name, exact: true })
  const inDialog = (name: string | RegExp) => dialog.getByRole('button', { name, exact: true })
  /** A tile of the page in view, by what it says. */
  const named = (label: string, on = page) => on.locator('section.page:not([inert]) [data-tile]', { hasText: label })
  const look = async (name: string, on = page) => {
    await ipad.settled()
    await on.screenshot({ path: `${pictures}/editor-${name}.png` })
  }
  const ask = (path: string, more: RequestInit = {}) => page.evaluate(({ path, more }) => fetch(path, more).then(async (r) => ({ status: r.status, text: await r.text() })), { path, more })
  const withKey = { authorization: `Bearer ${key}` }
  const everything: [string, string][] = [['picture', 'POST'], ['import', 'POST'], ['check', 'POST'], ['programs', 'GET'], ['program-picture?id=x', 'GET'], ['record', 'POST'], ['choose', 'POST']]

  await step('without permission, nothing for the editor answers, and no action tells what it does', async () => {
    for (const [path, method] of everything)
      for (const headers of [{}, withKey]) {
        const { status } = await ask(`/api/edit/${path}`, { method, headers, ...(method === 'POST' && { body: '{}' }) })
        assert.equal(status, 403, path)
      }
    assert.equal((await ask(`/api/picture/${'0'.repeat(32)}`)).status, 401)
    assert.equal((await ask(`/api/picture/${'0'.repeat(32)}`, { headers: withKey })).status, 404)
    const { answers } = await talk(page, [{ type: 'hello', key }], 400)
    const deck = answers.find((a) => a.type === 'deck')!
    assert.ok(Object.values<Record<string, unknown>>(deck.actions).every((a) => a.name && !('do' in a)), 'only names')
  })

  await ipad.button('Edit').click()
  await pc.getByRole('button', { name: 'Allow editing' }).click()
  await ipad.button('Done').waitFor()

  await step('a new page gets a name and an icon', async () => {
    await ipad.button('Deck').click()
    await look('deck-panel')
    await inSheet('Add a page').click()
    await look('templates')
    await dialog.getByRole('button', { name: /^Empty/ }).click()
    await sheet.getByLabel('Name').fill('Mine')
    await inSheet('Change the icon').click()
    await dialog.getByLabel('Search icons').fill('game')
    await inDialog('game controller').first().waitFor()
    await look('icons')
    await inDialog('game controller').first().click()
    await look('page-panel')
    await until(() => saved().pages[1]?.name === 'Mine' && saved().pages[1].icon === 'game-controller', 'the page')
  })

  await step('a program, with its own icon', async () => {
    await ipad.button('Add tile').click()
    await look('add')
    await inDialog('Open a program').click()
    await dialog.getByLabel('Search programs').waitFor()
    if (pretend) {
      await inDialog('Paint').waitFor()
      await look('programs')
      await dialog.getByLabel('Search programs').fill('pai')
      assert.equal(await dialog.locator('.list button').count(), 1)
      await inDialog('Paint').click()
      await dialog.getByLabel('If it is open already, go to its window').check()
      await inDialog('Add').click()
      await named('Paint').locator('img').waitFor()
    } else {
      // Whatever this PC has
      await dialog.locator('.list button').first().waitFor({ timeout: 30_000 })
      await dialog.locator('.list img').first().waitFor({ timeout: 30_000 })
      console.log(`    ${await dialog.locator('.list button').count()} programs: ${(await dialog.locator('.list button').allTextContents()).slice(0, 12).join(', ')}`)
      await look('programs')
      await dialog.locator('.list button:has(img)').first().click()
      await inDialog('Add').click()
      await page.locator('section[aria-label=Mine] [data-tile] img').waitFor()
    }
  })

  await step('a website and a shortcut', async () => {
    await ipad.button('Add tile').click()
    await inDialog('Open a website').click()
    await dialog.getByLabel('Address').fill('www.wikipedia.org')
    await inDialog('Add').click()
    await named('Wikipedia').waitFor()

    await ipad.button('Add tile').click()
    await inDialog('Press a shortcut').click()
    await inDialog('Win').click()
    await dialog.getByLabel('Key').selectOption('E')
    await dialog.getByText('Win+E', { exact: true }).waitFor()
    await look('shortcut')
    await inDialog('Add').click()
    await named('Win+E').waitFor()
    await sheet.getByLabel('Name').fill('Files')
    await named('Files').waitFor()
  })

  if (pretend) {
    await step('a shortcut is recorded on the PC, and a file is chosen there', async () => {
      await ipad.button('Add tile').click()
      await inDialog('Press a shortcut').click()
      await inDialog('Record it on the PC').click()
      await dialog.getByText('Nothing yet').waitFor()
      writeFileSync(join(folder, 'pretend-shortcut'), 'Ctrl+Shift+K')
      await inDialog('Record it on the PC').click()
      await dialog.getByText('Ctrl+Shift+K', { exact: true }).waitFor()
      await inDialog('Add').click()
      await named('Ctrl+Shift+K').waitFor()

      writeFileSync(join(folder, 'pretend-file'), 'C:\\Games\\chess.exe')
      await ipad.button('Add tile').click()
      await inDialog('Open a file or folder').click()
      await inDialog('Choose a file on the PC').click()
      await page.waitForFunction(() => [...document.querySelectorAll('input')].some((i) => i.value.endsWith('chess.exe')))
      await look('file')
      await inDialog('Add').click()
      await named('chess.exe').waitFor()
    })
  }

  await step('hold, swipe up and swipe down, a macro, and a mistake that is explained', async () => {
    await ipad.press(await ipad.middle(named('Files')))
    await inSheet(/^Hold/).click()
    await inDialog('Several things in a row').click()
    await inDialog('Press a shortcut').last().click()
    await dialog.getByLabel('Key').selectOption('F5')
    await inDialog('Add a step').click()
    await inDialog('Wait').click()
    await dialog.getByLabel('Seconds').fill('0.2')
    await inDialog('Add a step').click()
    await inDialog('Type a text').last().click()
    await dialog.getByLabel('Text').fill('a secret sentence')
    await look('macro')
    await inDialog(/Wait 0.2 s/).click()
    await dialog.getByLabel('Seconds').fill('90')
    await inDialog('Use this').click()
    await dialog.getByText('This doesn\'t work: a wait is longer than a minute.').waitFor()
    await dialog.getByLabel('Seconds').fill('0.2')
    await inDialog('Move step 3 up').click()
    await inDialog('Use this').click()
    await dialog.waitFor({ state: 'detached' })
    await inSheet(/^Swipe up/).click()
    await inDialog('Control the PC').click()
    await inDialog('Show the desktop').click()
    await look('system')
    await inDialog('Use this').click()
    await sheet.getByText('Show the desktop').waitFor()
    await inSheet(/^Swipe down/).click()
    await inDialog('Type a text').click()
    await dialog.getByLabel('Text').fill('Kind regards')
    await inDialog('Use this').click()
    await sheet.getByText('Type a text').waitFor()
    // And taken away again
    await inSheet(/^Swipe down/).click()
    await inDialog('Do nothing').click()
    await dialog.waitFor({ state: 'detached' })
    await look('tile-panel')
    assert.equal(await sheet.getByText('Type a text').count(), 0)
  })

  await step('an own picture, made smaller, and an emoji', async () => {
    await inSheet('Change the icon').click()
    await inDialog('Own picture').click()
    await look('own-picture')
    await dialog.getByLabel('Choose a picture').setInputFiles(await photo(page, 3000, 2000, 180))
    await dialog.waitFor({ state: 'detached' })
    await named('Files').locator('img.tile-picture').waitFor()
    await inSheet('Picture').click()
    await named('Files').locator('img.filling').waitFor()
    const size = await named('Files').locator('img').evaluate((i) => [(i as HTMLImageElement).naturalWidth, (i as HTMLImageElement).naturalHeight])
    assert.ok(Math.max(...size) <= 640 && Math.min(...size) > 300, `${size}`)

    await ipad.press(await ipad.middle(named('Wikipedia')))
    await inSheet('Change the icon').click()
    await inDialog('Emoji').click()
    await look('emoji')
    await dialog.getByLabel('Any emoji').fill('🦊🦊')
    await inDialog('Use 🦊').click()
    await named('Wikipedia').getByText('🦊').waitFor()
    await sheet.getByRole('button', { name: 'green' }).click()
    await inSheet('Colour').click()
    await ipad.settled()
    const [fill, words] = await named('Wikipedia').locator('.tile').evaluate((t) => [t, t.querySelector('.label')!].map((n) => getComputedStyle(n)).map((c, i) => (i ? c.color : c.backgroundColor)))
    assert.notEqual(fill, words)
    assert.equal(fill, await sheet.getByRole('button', { name: 'green' }).evaluate((b) => getComputedStyle(b).backgroundColor))
    await look('filled')
    // What is no picture is refused
    await inSheet('Change the icon').click()
    await inDialog('Own picture').click()
    await dialog.getByLabel('Choose a picture').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('no picture') })
    await dialog.getByRole('alert').waitFor()
    await inDialog('Cancel').click()
    const raw = await ask('/api/edit/picture', { method: 'POST', headers: withKey, body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
    assert.equal(raw.status, 403)
  })

  await step('a folder is filled, sorted and emptied', async () => {
    await ipad.button('Add tile').click()
    await inDialog('Folder').click()
    await sheet.getByLabel('Name').fill('Box')
    await inSheet('Open it, to change what is inside').click()
    for (const name of ['Turn the volume up', 'Turn the volume down', 'Put the PC to sleep']) {
      await ipad.button('Add tile').click()
      await inDialog('Control the PC').click()
      await inDialog(name).click()
      await inDialog('Add').click()
      await dialog.and(page.locator('dialog')).waitFor({ state: 'detached' })
    }
    const inside = page.locator('.inside [data-tile]')
    assert.deepEqual((await inside.allInnerTexts()).map((t) => t.trim()), ['Louder', 'Quieter', 'Sleep'])
    await look('folder')
    const first = await ipad.middle(inside.nth(0))
    const last = await ipad.middle(inside.nth(2))
    await ipad.drag([first], last.x - first.x, last.y - first.y, { steps: 12 })
    await ipad.settled()
    assert.deepEqual((await inside.allInnerTexts()).map((t) => t.trim()), ['Quieter', 'Sleep', 'Louder'])
    await ipad.press(await ipad.middle(inside.nth(0)))
    await inSheet('Take out of the folder').click()
    await named('Quieter').first().waitFor()
    await inSheet('Move into “Box”').click()
    await until(() => saved().pages[1].tiles.find((t: { label: string }) => t.label === 'Box')?.inside.length === 3, 'the folder')
  })

  await step('a slider, a clock and larger or smaller tiles', async () => {
    for (const what of ['Volume slider', 'Clock']) {
      await ipad.button('Add tile').click()
      await inDialog(what).click()
      await dialog.waitFor({ state: 'detached' })
    }
    await ipad.button('Page').click()
    for (const size of ['Large', 'Small', 'Normal']) {
      const before = await ipad.box(named('Files'))
      await inSheet(size).click()
      assert.notEqual((await ipad.box(named('Files'))).width, before.width, size)
      await look(`size-${size.toLowerCase()}`)
    }
  })

  await step('the wallpaper: one for the deck, and another one for this page', async () => {
    const behind = page.locator('.app > .wallpaper')
    await inSheet('Its own').click()
    await inSheet('Aurora').click()
    await look('wallpaper-page')
    await until(() => saved().pages[1].wallpaper?.ready === 'aurora', 'the page’s')
    await ipad.button('Deck').click()
    await sheet.getByLabel('Choose your own picture').setInputFiles(await photo(page, 4000, 3000, 20))
    await until(() => 'picture' in saved().wallpaper, 'the deck’s')
    await inSheet('Start').click()
    await behind.locator('img').waitFor()
    await ipad.settled()
    await look('wallpaper-deck')
    await inSheet('Mine').click()
    await ipad.settled()
    assert.equal(await behind.locator('.layer').last().evaluate((l) => l.tagName), 'svg')
    for (const file of kept()) assert.match(file, /^[0-9a-f]{32}$/)
  })

  await step('undo goes all the way back, and the PC follows', async () => {
    await ipad.button('Page').click()
    const before = JSON.stringify(saved().pages)
    await inSheet('Duplicate').click()
    await until(() => saved().pages.length === 4, 'the copy')
    await inSheet('Delete').click()
    await until(() => saved().pages.length === 3, 'without it')
    await ipad.button('Undo').click()
    await ipad.button('Undo').click()
    await until(() => JSON.stringify(saved().pages) === before, 'as before')
  })

  await step('the PC knows every key that can be chosen, and accepts every ready-made page', async () => {
    for (const k of keyGroups.flatMap(([, all]) => all)) {
      const { status, text } = await ask('/api/edit/check', { method: 'POST', headers: { ...withKey, 'content-type': 'application/json' }, body: JSON.stringify({ do: 'keys', keys: `Ctrl+Win+${k}` }) })
      assert.equal(status, 204, `${k}: ${text}`)
    }
    const names = ['Music', 'Windows', 'Browser', 'Writing', 'Number pad']
    for (const name of names) {
      await ipad.button('Deck').click()
      await inSheet('Add a page').click()
      await dialog.getByRole('button', { name: new RegExp(`^${name}`) }).click()
      await until(() => saved().pages.some((p: { name: string }) => p.name === name), name)
      await ipad.button('Page').click()
      await look(`template-${name.toLowerCase().replace(' ', '-')}`)
    }
    for (const _ of names) await ipad.button('Undo').click()
    await until(() => saved().pages.length === 3, 'without them')
  })

  await ipad.button('Done').click()
  if (pretend) {
    await step('everything does what was chosen', async () => {
      const expect = async (lines: (string | RegExp)[], act: () => Promise<unknown>) => {
        const before = done().length
        await act()
        await until(() => done().length >= before + lines.length, `${lines}`)
        const did = done().slice(before)
        lines.forEach((l, i) => (typeof l === 'string' ? assert.equal(did[i], l) : assert.match(did[i]!, l)))
        assert.equal(did.length, lines.length)
        await page.locator('[data-state]').first().waitFor({ state: 'detached' })
      }
      const tap = async (label: string) => ipad.press(await ipad.middle(named(label)))
      await ipad.settled()
      await expect(['front mspaint.exe'], () => tap('Paint'))
      await expect(['open https://www.wikipedia.org'], () => tap('Wikipedia'))
      await expect(['press [Code(91), Code(69)]'], () => tap('Files'))
      await expect([/^press \[Code\(17\), Code\(16\), Code\(75\)\]/], () => tap('Ctrl+Shift+K'))
      await expect(['open C:\\Games\\chess.exe'], () => tap('chess.exe'))
      await expect([/^press \[Code\(116\)\]/, 'type a secret sentence'], async () => ipad.press(await ipad.middle(named('Files')), 600))
      await expect([/./], async () => ipad.drag([await ipad.middle(named('Files'))], 0, -60))
    })
  }

  await step('it looks right everywhere', () => looksRight(ipad, ['Mine'], 'editor'))

  let file = ''
  await step('a page goes into a file', async () => {
    await ipad.button('Mine').click()
    await ipad.button('Edit').click()
    await ipad.button('Page').click()
    await inSheet('Export this page').click()
    await look('export')
    const download = page.waitForEvent('download')
    await inDialog('Save the file').click()
    const got = await download
    assert.equal(got.suggestedFilename(), 'rustydeck Mine.json')
    file = await got.path()
    await inSheet('Delete').click()
    await until(() => saved().pages.length === 2, 'deleted')
  })

  await step('before an imported page can do anything, its actions are shown', async () => {
    const before = JSON.stringify(saved())
    const bring = async (what: string | { name: string; mimeType: string; buffer: Buffer }) => {
      if (!(await sheet.getByLabel('Import pages').count())) await ipad.button('Deck').click()
      await sheet.getByLabel('Import pages').setInputFiles(what)
    }
    await bring(file)
    await dialog.getByText('Types “a secret sentence”').waitFor()
    if (pretend) await dialog.getByText('Goes to the window of mspaint.exe').waitFor()
    await look('import')
    assert.equal(JSON.stringify(saved()), before, 'nothing is saved yet')
    await inDialog('Cancel').click()
    await dialog.waitFor({ state: 'detached' })

    await bring(file)
    await inDialog('Only how they look').click()
    await named('Files').locator('img.filling').waitFor()
    await until(() => saved().pages.length === 3, 'the page')
    const harmless = saved().pages.find((p: { name: string }) => p.name === 'Mine')
    assert.ok(harmless.tiles.every((t: { does: object; inside?: { does: object }[] }) => [t, ...(t.inside ?? [])].every((x) => !Object.keys(x.does ?? {}).length)))
    await ipad.button('Undo').click()

    await bring(file)
    await inDialog('Add with what they do').click()
    await named('Files').locator('img.filling').waitFor()
    await until(() => saved().pages.length === 3, 'the page again')
    for (const [name, text] of [['empty', ''], ['other', '{"rustydeck":2,"pages":[],"actions":{}}'], ['evil', readFileSync(file, 'utf8').replaceAll('"F5"', '"Nonsense"')]] as const) {
      await bring({ name: `${name}.json`, mimeType: 'application/json', buffer: Buffer.from(text) })
      await dialog.getByRole('alert').waitFor()
      if (name === 'evil') await look('import-refused')
      await inDialog('Close').click()
      await dialog.waitFor({ state: 'detached' })
    }
    await ipad.button('Done').click()
    if (pretend) {
      const count = done().length
      await ipad.settled()
      await ipad.press(await ipad.middle(named('Wikipedia')))
      await until(() => done().length > count, 'the imported tile works')
    }
  })

  await step('the same editor in the PC’s browser, without permission, and the iPad follows', async () => {
    const context = await open(false)
    const desk = await context.newPage()
    desk.setDefaultTimeout(8000)
    await desk.setViewportSize({ width: 1500, height: 950 })
    await desk.goto(`${home}/pc`)
    await desk.getByRole('link', { name: 'Edit the deck' }).click()
    await desk.locator('.ipad').waitFor()
    const [frame, room] = [(await desk.locator('.ipad').boundingBox())!, (await desk.locator('.desk').boundingBox())!]
    assert.ok(frame.x >= room.x - 1 && frame.y >= room.y - 1 && frame.x + frame.width <= room.x + room.width + 1 && frame.y + frame.height <= room.y + room.height + 1, 'the whole iPad is in view')
    await look('on-pc', desk)
    await desk.locator('nav').getByRole('button', { name: 'Deck' }).click()
    await desk.locator('.sheet').getByRole('button', { name: 'Mine' }).click()
    await desk.waitForTimeout(700)
    const tile = named('Wikipedia', desk)
    const [from, hole] = [await tile.boundingBox(), await desk.locator('section[aria-label=Mine] .hole').last().boundingBox()]
    await desk.mouse.move(from!.x + 40, from!.y + 40)
    await desk.mouse.down()
    await desk.mouse.move(hole!.x + 40, hole!.y + 40, { steps: 10 })
    await desk.mouse.up()
    await desk.waitForTimeout(400)
    const now = (await tile.boundingBox())!
    assert.ok(Math.abs(now.x - hole!.x) < 8 && Math.abs(now.y - hole!.y) < 8, 'it is under the mouse')
    await desk.locator('.sheet').getByLabel('Name').fill('Lexicon')
    await look('on-pc-tile', desk)
    await named('Lexicon').waitFor()
    await desk.locator('nav').getByRole('button', { name: 'Turn upright' }).click()
    await desk.waitForTimeout(400)
    await look('on-pc-upright', desk)
    // Nothing can be started from there
    const count = done().length
    const answers = await desk.evaluate(() => new Promise<string[]>((ready) => {
      const socket = new WebSocket(`ws://${location.host}/api/pc/live`)
      const heard: string[] = []
      socket.onmessage = (e) => heard.push(e.data)
      socket.onopen = () => {
        socket.send(JSON.stringify({ type: 'hello', key: '' }))
        socket.send(JSON.stringify({ type: 'run', n: 1, action: 'lock', confirmed: true }))
      }
      setTimeout(() => ready(heard), 800)
    }))
    assert.ok(!answers.some((a) => a.includes('"ok":true')))
    assert.equal(done().length, count)
    await desk.locator('nav').getByRole('button', { name: 'Done' }).click()
    await desk.waitForURL('**/pc')

    // The PC page has a wallpaper of its own
    for (const box of await desk.locator('.choice').evaluateAll((all) => all.map((c) => [c, c.querySelector('.wallpaper')!].map((n) => n.getBoundingClientRect().x)))) assert.equal(box[0], box[1])
    await desk.getByRole('button', { name: 'Embers' }).click()
    await until(() => saved().pc_wallpaper?.ready === 'embers', 'the PC page’s')
    await desk.waitForTimeout(700)
    await desk.screenshot({ path: `${pictures}/editor-pc-page.png`, fullPage: true })
    await desk.getByLabel('Choose your own picture').setInputFiles(await photo(page, 2500, 1500, 260))
    await until(() => 'picture' in saved().pc_wallpaper, 'the PC page’s own')
    await desk.locator('.wallpaper img').first().waitFor()
    assert.notDeepEqual(saved().pc_wallpaper, saved().wallpaper)
    await context.close()
  })

  await step('a second iPad gets it all, also after a restart', async () => {
    const before = saved()
    await stop()
    await start()
    assert.deepEqual(saved(), before)
    const other = await Ipad.open(await open(), 'Start')
    await pair(pc, other.page)
    await other.button('Mine').click()
    await other.settled()
    await named('Files', other.page).locator('img.filling').waitFor()
    await named('Lexicon', other.page).waitFor()
    await other.button('Start').click()
    await other.page.locator('.app > .wallpaper img').waitFor()
    // It hears names, and not what is behind them
    assert.ok(!JSON.stringify((await talk(other.page, [{ type: 'hello', key: new URL(other.page.url()).hash.slice(5) }], 400)).answers).includes('secret'))
    await other.page.context().close()
  })

  await step('the log holds nothing that was typed or chosen', async () => {
    const log = readFileSync(join(folder, 'rustydeck.log'), 'utf8')
    assert.doesNotMatch(log, /secret|regards|wikipedia|chess|mspaint|Shift/i)
    assert.ok(!log.includes(key))
  })
  for (const file of ['pretend-shortcut', 'pretend-file']) rmSync(join(folder, file), { force: true })
  assert.deepEqual(errors, [])
} catch (e) {
  for (const [n, context] of browser.contexts().entries()) for (const p of context.pages()) await p.screenshot({ path: `${pictures}/editor-failed-${n}.png` }).catch(() => {})
  throw e
} finally {
  await browser.close()
  await stop()
}
console.log('all good')
