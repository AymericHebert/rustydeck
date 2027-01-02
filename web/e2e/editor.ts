// Building pages in the PC's window, with the mouse and the keyboard, while an iPad follows. With own pictures, wallpapers, and pages in a file.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from 'playwright-core'
import { keyGroups } from '../src/deck/actions.ts'
import { Ipad, looksRight, pair, side, sideways, talk } from './ipad.ts'
import { done, folder, home, openBrowser, pictures, pretend, start, step, stop } from './program.ts'

await start()
const browser = await openBrowser()
const errors: string[] = []
async function open(hasTouch = true) {
  const viewport = hasTouch ? sideways : { width: 1600, height: 950 }
  const context = await browser.newContext({ viewport, hasTouch, ignoreHTTPSErrors: true, acceptDownloads: true })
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
  const desk = await Ipad.open(await open(false), 'Start')
  const pc = desk.page
  pc.setDefaultTimeout(8000)
  const ipad = await Ipad.open(await open(), 'Start')
  const { page } = ipad
  await pair(pc, page)
  const key = new URL(page.url()).hash.slice(5)
  const panel = pc.locator('.panel')
  const dialog = pc.getByRole('dialog')
  const inPanel = (name: string | RegExp) => panel.getByRole('button', { name, exact: true })
  const inDialog = (name: string | RegExp) => dialog.getByRole('button', { name, exact: true })
  const inSide = (name: string | RegExp) => side(pc).getByRole('button', { name, exact: true })
  const header = (name: string) => pc.locator('header').getByRole('button', { name, exact: true })
  const inMenu = (name: string) => pc.getByRole('menu').getByRole('menuitem', { name })
  /** A tile of the page in view, by what it says. */
  const named = (label: string, on = pc) => on.locator('section.page:not([inert]) [data-tile]', { hasText: label })
  const chosen = () => pc.locator('.chosen[data-tile]').innerText().then((t) => t.trim())
  const look = async (name: string, on = pc) => {
    await desk.settled()
    await on.screenshot({ path: `${pictures}/editor-${name}.png` })
  }
  const nothingChosen = async () => {
    for (let i = 0; i < 3; i++) await pc.keyboard.press('Escape')
    await panel.getByRole('heading', { name: 'Page', exact: true }).waitFor()
  }
  async function pull(from: { x: number; y: number }, to: { x: number; y: number }) {
    await pc.mouse.move(from.x, from.y)
    await pc.mouse.down()
    await pc.mouse.move(to.x, to.y, { steps: 10 })
    await pc.mouse.up()
    await desk.settled()
  }
  const ask = (on: Page, path: string, more: RequestInit = {}) => on.evaluate(({ path, more }) => fetch(path, more).then(async (r) => ({ status: r.status, text: await r.text() })), { path, more })
  const withKey = { authorization: `Bearer ${key}` }

  await step('nothing for the editor answers an iPad, not even with its key', async () => {
    const everything: [string, string][] = [['picture', 'POST'], ['import', 'POST'], ['check', 'POST'], ['programs', 'GET'], ['program-picture?id=x', 'GET'], ['open-programs', 'GET'], ['record', 'POST'], ['choose', 'POST']]
    for (const [path, method] of everything) {
      const { status } = await ask(page, `/api/edit/${path}`, { method, headers: withKey, ...(method === 'POST' && { body: '{}' }) })
      assert.equal(status, 404, path)
    }
    assert.equal((await ask(page, `/api/picture/${'0'.repeat(32)}`)).status, 401)
    assert.equal((await ask(page, `/api/picture/${'0'.repeat(32)}`, { headers: withKey })).status, 404)
  })

  await step('a new page gets a name and an icon', async () => {
    await inSide('Start').click()
    await look('window')
    await inSide('Add a page').click()
    await look('templates')
    await dialog.getByRole('button', { name: /^Empty/ }).click()
    await panel.getByLabel('Name').fill('Mine')
    await inPanel('Change the icon').click()
    await dialog.getByLabel('Search icons').fill('game')
    await inDialog('game controller').first().waitFor()
    await look('icons')
    await inDialog('game controller').first().click()
    await look('page-panel')
    await until(() => saved().pages[1]?.name === 'Mine' && saved().pages[1].icon === 'game-controller', 'the page')
  })

  await step('a program, with its own icon', async () => {
    await inSide('Open a program').click()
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
      await pc.locator('section[aria-label=Mine] [data-tile] img').waitFor()
      // Its own name could hold words that are looked for later
      await panel.getByLabel('Name').fill('Program')
    }
  })

  await step('a website and a shortcut', async () => {
    await inSide('Open a website').click()
    await dialog.getByLabel('Address').fill('www.wikipedia.org')
    await inDialog('Add').click()
    await named('Wikipedia').waitFor()

    await inSide('Press a shortcut').click()
    await inDialog('Win').click()
    await dialog.getByLabel('Key').selectOption('E')
    await dialog.getByText('Win+E', { exact: true }).waitFor()
    await look('shortcut')
    await inDialog('Add').click()
    await named('Win+E').waitFor()
    await panel.getByLabel('Name').fill('Files')
    await named('Files').waitFor()
  })

  if (pretend) {
    await step('a shortcut is recorded on the PC, and a file is chosen there', async () => {
      await inSide('Press a shortcut').click()
      await inDialog('Record it on the PC').click()
      await dialog.getByText('Nothing yet').waitFor()
      writeFileSync(join(folder, 'pretend-shortcut'), 'Ctrl+Shift+K')
      await inDialog('Record it on the PC').click()
      await dialog.getByText('Ctrl+Shift+K', { exact: true }).waitFor()
      await inDialog('Add').click()
      await named('Ctrl+Shift+K').waitFor()

      writeFileSync(join(folder, 'pretend-file'), 'C:\\Games\\chess.exe')
      await inSide('Open a file or folder').click()
      await inDialog('Choose a file on the PC').click()
      await pc.waitForFunction(() => [...document.querySelectorAll('input')].some((i) => i.value.endsWith('chess.exe')))
      await look('file')
      await inDialog('Add').click()
      await named('chess.exe').waitFor()
    })
  }

  await step('hold, swipe up and swipe down, a macro, and a mistake that is explained', async () => {
    await named('Files').click()
    await inPanel(/^Hold/).click()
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
    await inPanel(/^Swipe up/).click()
    await inDialog('Control the PC').click()
    await inDialog('Show the desktop').click()
    await look('system')
    await inDialog('Use this').click()
    await panel.getByText('Show the desktop').waitFor()
    await inPanel(/^Swipe down/).click()
    await inDialog('Type a text').click()
    await dialog.getByLabel('Text').fill('Kind regards')
    await inDialog('Use this').click()
    await panel.getByText('Type a text').waitFor()
    // And taken away again
    await inPanel(/^Swipe down/).click()
    await inDialog('Do nothing').click()
    await dialog.waitFor({ state: 'detached' })
    await look('tile-panel')
    assert.equal(await panel.getByText('Type a text').count(), 0)
  })

  await step('an own picture, made smaller, and an emoji', async () => {
    await inPanel('Change the icon').click()
    await inDialog('Own picture').click()
    await look('own-picture')
    await dialog.getByLabel('Choose a picture').setInputFiles(await photo(pc, 3000, 2000, 180))
    await dialog.waitFor({ state: 'detached' })
    await named('Files').locator('img.tile-picture').waitFor()
    await inPanel('Picture').click()
    await named('Files').locator('img.filling').waitFor()
    const size = await named('Files').locator('img').evaluate((i) => [(i as HTMLImageElement).naturalWidth, (i as HTMLImageElement).naturalHeight])
    assert.ok(Math.max(...size) <= 640 && Math.min(...size) > 300, `${size}`)

    await named('Wikipedia').click()
    await inPanel('Change the icon').click()
    await inDialog('Emoji').click()
    await look('emoji')
    await dialog.getByLabel('Any emoji').fill('🦊🦊')
    await inDialog('Use 🦊').click()
    await named('Wikipedia').getByText('🦊').waitFor()
    await panel.getByRole('button', { name: 'green' }).click()
    await inPanel('Colour').click()
    await desk.settled()
    const [fill, words] = await named('Wikipedia').locator('.tile').evaluate((t) => [t, t.querySelector('.label')!].map((n) => getComputedStyle(n)).map((c, i) => (i ? c.color : c.backgroundColor)))
    assert.notEqual(fill, words)
    assert.equal(fill, await panel.getByRole('button', { name: 'green' }).evaluate((b) => getComputedStyle(b).backgroundColor))
    await look('filled')
    // What is no picture is refused
    await inPanel('Change the icon').click()
    await inDialog('Own picture').click()
    await dialog.getByLabel('Choose a picture').setInputFiles({ name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('no picture') })
    await dialog.getByRole('alert').waitFor()
    await inDialog('Cancel').click()
    const raw = await ask(pc, '/api/edit/picture', { method: 'POST', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' })
    assert.ok(raw.status >= 400, `${raw.status}`)
  })

  await step('a folder is filled, sorted and emptied', async () => {
    await inSide('Folder').click()
    await panel.getByLabel('Name').fill('Box')
    await named('Box').dblclick()
    for (const name of ['Turn the volume up', 'Turn the volume down', 'Put the PC to sleep']) {
      await inSide('Control the PC').click()
      await inDialog(name).click()
      await inDialog('Add').click()
      await pc.locator('dialog').waitFor({ state: 'detached' })
    }
    const inside = pc.locator('.inside [data-tile]')
    const names = async () => (await inside.allInnerTexts()).map((t) => t.trim())
    assert.deepEqual(await names(), ['Louder', 'Quieter', 'Sleep'])
    await look('folder')
    await pull(await desk.middle(inside.nth(0)), await desk.middle(inside.nth(2)))
    assert.deepEqual(await names(), ['Quieter', 'Sleep', 'Louder'])
    await inside.nth(0).click()
    await inPanel('Take out of the folder').click()
    await named('Quieter').first().waitFor()
    await named('Quieter').first().click({ button: 'right' })
    await inMenu('Move into “Box”').click()
    await until(() => saved().pages[1].tiles.find((t: { label: string }) => t.label === 'Box')?.inside.length === 3, 'the folder')
  })

  await step('the mouse moves a tile and changes its size, and the iPad follows', async () => {
    const box = () => desk.box(named('Files'))
    const before = await box()
    const hole = (await pc.locator('section[aria-label=Mine] .hole').last().boundingBox())!
    await pull({ x: before.x + 40, y: before.y + 40 }, { x: hole.x + 40, y: hole.y + 40 })
    const there = await box()
    assert.ok(Math.abs(there.x - hole.x) < 8 && Math.abs(there.y - hole.y) < 8, 'it is under the mouse')
    const corner = await desk.middle(named('Files').locator('.corner'))
    // The last place of the page: a larger tile has to go up and left first
    await pc.keyboard.press('ArrowLeft')
    await desk.settled()
    assert.ok((await box()).x < there.x - 40, 'the arrow moves it')
    await pull({ x: corner.x - (there.x - (await box()).x), y: corner.y }, corner)
    assert.ok((await box()).width > there.width * 1.8, 'wider')
    await pc.keyboard.press('Shift+ArrowLeft')
    await desk.settled()
    assert.ok((await box()).width < there.width * 1.2, 'as before')
    await ipad.button('Mine').click()
    await until(() => saved().pages[1].tiles.length > 0, 'the page')
    await named('Files', page).waitFor()
  })

  await step('the keyboard and the right mouse button', async () => {
    const count = () => pc.locator('section[aria-label=Mine] [data-tile]').count()
    const all = await count()
    await named('Wikipedia').click()
    await pc.keyboard.press('Control+d')
    assert.equal(await count(), all + 1)
    await pc.keyboard.press('Delete')
    assert.equal(await count(), all)
    await pc.keyboard.press('Control+z')
    assert.equal(await count(), all + 1)
    await pc.keyboard.press('Control+y')
    assert.equal(await count(), all)
    await named('Wikipedia').click({ button: 'right' })
    await look('menu')
    await pc.keyboard.press('Escape')
    await named('Wikipedia').click({ button: 'right' })
    await inMenu('Copy').click()
    await inSide('Start').click()
    await pc.keyboard.press('Control+v')
    assert.match(await chosen(), /Wikipedia/)
    await pc.keyboard.press('Control+Shift+Z')
    await pc.keyboard.press('Control+z')
    await until(() => !JSON.stringify(saved().pages[0]).includes('Wikipedia'), 'without the copy')
    // While typing, the keys belong to the field
    await inSide('Mine').click()
    await named('Files').click()
    await panel.getByLabel('Name').click()
    await pc.keyboard.press('End')
    await pc.keyboard.press('Backspace')
    await named('File').waitFor()
    assert.equal(await count(), all)
    await panel.getByLabel('Name').fill('Files')
    await nothingChosen()
  })

  await step('a slider, a clock and larger or smaller tiles', async () => {
    for (const what of ['Volume slider', 'Clock']) await inSide(what).click()
    await nothingChosen()
    for (const size of ['Large', 'Small', 'Normal']) {
      const before = await desk.box(named('Files'))
      await inPanel(size).click()
      assert.notEqual((await desk.box(named('Files'))).width, before.width, size)
      await look(`size-${size.toLowerCase()}`)
    }
  })

  await step('the wallpaper: one for the deck, another one for this page, and one for the window', async () => {
    const settings = (name: string) => pc.getByRole('region', { name })
    await inPanel('Its own').click()
    await inPanel('Aurora').click()
    await look('wallpaper-page')
    await until(() => saved().pages[1].wallpaper?.ready === 'aurora', 'the page’s')
    await inSide('Settings').click()
    await settings('Wallpaper of the deck').getByLabel('Choose your own picture').setInputFiles(await photo(pc, 4000, 3000, 20))
    await until(() => 'picture' in saved().wallpaper, 'the deck’s')
    assert.equal(await settings('How long to hold').locator('[aria-pressed=true]').textContent(), '3 s')
    await settings('How long to hold').getByRole('button', { name: '1 s', exact: true }).click()
    await until(() => saved().hold === 1, 'a shorter hold')
    await settings('Background of this window').getByRole('button', { name: 'Embers' }).click()
    await until(() => saved().pc_wallpaper?.ready === 'embers', 'the window’s')
    await pc.waitForTimeout(700)
    await look('settings')
    for (const box of await pc.locator('.choice').evaluateAll((all) => all.map((c) => [c, c.querySelector('.wallpaper')!].map((n) => n.getBoundingClientRect().x)))) assert.equal(box[0], box[1])
    await settings('Background of this window').getByLabel('Choose your own picture').setInputFiles(await photo(pc, 2500, 1500, 260))
    await until(() => 'picture' in saved().pc_wallpaper, 'the window’s own')
    await pc.locator('.behind .wallpaper img').first().waitFor()
    assert.notDeepEqual(saved().pc_wallpaper, saved().wallpaper)
    await settings('Background of this window').getByRole('button', { name: 'Embers' }).click()

    const behind = pc.locator('.app > .wallpaper')
    await inSide('Start').click()
    await behind.locator('img').waitFor()
    await look('wallpaper-deck')
    await inSide('Mine').click()
    await desk.settled()
    assert.equal(await behind.locator('.layer').last().evaluate((l) => l.tagName), 'svg')
    for (const file of kept()) assert.match(file, /^[0-9a-f]{32}$/)
  })

  await step('a page is copied, moved and deleted, and undo goes all the way back', async () => {
    const before = JSON.stringify(saved().pages)
    await inSide('Mine').click({ button: 'right' })
    await inMenu('Duplicate').click()
    await until(() => saved().pages.length === 4, 'the copy')
    await inSide('Mine').nth(1).click({ button: 'right' })
    await inMenu('Move up').click()
    await pull(await desk.middle(inSide('Start')), await desk.middle(inSide('Shortcuts')))
    await until(() => saved().pages[3].name === 'Start', 'moved with the mouse')
    await inSide('Mine').first().click()
    await inPanel('Delete').click()
    await until(() => saved().pages.length === 3, 'without it')
    for (let i = 0; i < 4; i++) await header('Undo').click()
    await until(() => JSON.stringify(saved().pages) === before, 'as before')
    for (let i = 0; i < 4; i++) await header('Redo').click()
    await until(() => saved().pages.length === 3 && saved().pages[2].name === 'Start', 'and forward again')
    for (let i = 0; i < 4; i++) await header('Undo').click()
    await until(() => JSON.stringify(saved().pages) === before, 'as before')
  })

  await step('the Desktop Deck and the Gaming Deck use the programs of this PC', async () => {
    for (const name of ['Desktop Deck', 'Gaming Deck']) {
      await inSide('Add a page').click()
      await dialog.getByRole('button', { name: new RegExp(`^${name}`) }).click()
      await until(() => saved().pages.some((p: { name: string }) => p.name === name), name)
      if (pretend) {
        await pc.getByText('Toggle Mute').waitFor()
        await look(`once-${name.split(' ')[0]!.toLowerCase()}`)
        await inDialog('Got it').click()
        await named(name === 'Desktop Deck' ? 'Zen' : 'Battle.net').locator('img').waitFor()
      } else if (await dialog.count()) await inDialog('Got it').click()
      else console.log(`    ${await pc.locator('.toast').textContent()}`)
      await look(`template-${name.split(' ')[0]!.toLowerCase()}`)
      await header('Upright').click()
      await look(`template-${name.split(' ')[0]!.toLowerCase()}-upright`)
      await header('Sideways').click()
      await ipad.button(name).click()
      await look(`ipad-${name.split(' ')[0]!.toLowerCase()}`, page)
    }
    await looksRight(ipad, ['Desktop Deck', 'Gaming Deck'], 'template')
    if (!pretend) return
    const expect = async (on: string, label: string, lines: (string | RegExp)[]) => {
      await ipad.button(on).click()
      await ipad.settled()
      const before = done().length
      await ipad.press(await ipad.middle(named(label, page).first()))
      await until(() => done().length >= before + lines.length, label)
      lines.forEach((l, i) => (typeof l === 'string' ? assert.equal(done()[before + i], l) : assert.match(done()[before + i]!, l)))
      await page.locator('[data-state]').first().waitFor({ state: 'detached' })
    }
    await expect('Desktop Deck', 'New tab', ['front zen.exe', 'press [Code(17), Code(84)]'])
    await expect('Desktop Deck', 'Other screen', ['press [Code(91), Code(16), Code(39)]'])
    await expect('Desktop Deck', 'Mute mic', ['press [Code(124)]'])
    await expect('Gaming Deck', 'Battle.net', ['open shell:AppsFolder\\Pretend.BattleNet'])
    await expect('Gaming Deck', 'Steam', ['open steam://open/games'])
    await expect('Gaming Deck', 'Save last 30 s', ['press [Code(91), Code(18), Code(71)]'])
    await expect('Gaming Deck', 'Game on', ['open shell:AppsFolder\\Pretend.Discord', 'open steam://open/games'])
  })
  for (let i = 0; i < 2; i++) await header('Undo').click()
  await until(() => saved().pages.length === 3, 'without them')
  await inSide('Mine').click()
  await ipad.button('Mine').click()

  await step('the PC knows every key that can be chosen, and accepts every ready-made page', async () => {
    for (const k of keyGroups.flatMap(([, all]) => all)) {
      const { status, text } = await ask(pc, '/api/edit/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ do: 'keys', keys: `Ctrl+Win+${k}` }) })
      assert.equal(status, 204, `${k}: ${text}`)
    }
    const names = ['Music', 'PC stats', 'Windows', 'Browser', 'Writing', 'Number pad']
    for (const name of names) {
      await inSide('Add a page').click()
      await dialog.getByRole('button', { name: new RegExp(`^${name}`) }).click()
      await until(() => saved().pages.some((p: { name: string }) => p.name === name), name)
      await look(`template-${name.toLowerCase().replace(' ', '-')}`)
    }
    for (const _ of names) await header('Undo').click()
    await until(() => saved().pages.length === 3, 'without them')
  })

  await ipad.button('Mine').click()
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
      const tap = async (label: string) => ipad.press(await ipad.middle(named(label, page)))
      await ipad.settled()
      await expect(['front mspaint.exe'], () => tap('Paint'))
      await expect(['open https://www.wikipedia.org'], () => tap('Wikipedia'))
      await expect(['press [Code(91), Code(69)]'], () => tap('Files'))
      await expect([/^press \[Code\(17\), Code\(16\), Code\(75\)\]/], () => tap('Ctrl+Shift+K'))
      await expect(['open C:\\Games\\chess.exe'], () => tap('chess.exe'))
      await expect([/^press \[Code\(116\)\]/, 'type a secret sentence'], async () => ipad.press(await ipad.middle(named('Files', page)), 1200))
      const before = done().length
      await ipad.press(await ipad.middle(named('Files', page)), 700)
      await page.waitForTimeout(600)
      assert.equal(done().length, before, 'let go too early: neither the hold nor the tap')
      await expect([/./], async () => ipad.drag([await ipad.middle(named('Files', page))], 0, -60))
    })
  }

  await step('it looks right everywhere', () => looksRight(ipad, ['Mine'], 'editor'))

  let file = ''
  await step('a page goes into a file', async () => {
    await inSide('Mine').click()
    await nothingChosen()
    await inPanel('Export this page…').click()
    await look('export')
    const download = pc.waitForEvent('download')
    await inDialog('Save the file').click()
    const got = await download
    assert.equal(got.suggestedFilename(), 'rustydeck Mine.json')
    file = await got.path()
    await inPanel('Delete').click()
    await until(() => saved().pages.length === 2, 'deleted')
  })

  await step('before an imported page can do anything, its actions are shown', async () => {
    const before = JSON.stringify(saved())
    const bring = async (what: string | { name: string; mimeType: string; buffer: Buffer }) => {
      await inSide('Settings').click()
      await pc.getByLabel('Import pages').setInputFiles(what)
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
    await header('Undo').click()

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
    // Its page was gone for a while, so the iPad went to another one
    await ipad.button('Mine').click()
    if (pretend) {
      const count = done().length
      await ipad.settled()
      await ipad.press(await ipad.middle(named('Wikipedia', page)))
      await until(() => done().length > count, 'the imported tile works')
    }
  })

  await step('the whole iPad is in view in a window of any size, and nothing can be started from there', async () => {
    await inSide('Mine').click()
    for (const size of [{ width: 2000, height: 1050 }, { width: 1100, height: 700 }, { width: 1600, height: 950 }]) {
      await pc.setViewportSize(size)
      for (const way of ['Upright', 'Sideways']) {
        await header(way).click()
        await pc.waitForTimeout(300)
        const [frame, room] = [(await pc.locator('.ipad').boundingBox())!, (await pc.locator('.canvas').boundingBox())!]
        assert.ok(frame.x >= room.x - 1 && frame.y >= room.y - 1 && frame.x + frame.width <= room.x + room.width + 1 && frame.y + frame.height <= room.y + room.height + 1, `${size.width}, ${way}`)
        await look(`window-${size.width}-${way.toLowerCase()}`)
      }
      assert.equal(await pc.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
      assert.equal((await pc.locator('header').boundingBox())!.y, 0, 'the window has not slipped')
    }
    await named('Wikipedia').click()
    await panel.getByLabel('Name').fill('Lexicon')
    await named('Lexicon', page).waitFor()
    const count = done().length
    const answers = await pc.evaluate(() => new Promise<string[]>((ready) => {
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
