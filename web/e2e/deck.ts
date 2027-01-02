// The paired deck with the real program: actions, the volume, and changes that come from the PC.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Ipad, looksRight, pair, side, sideways, talk } from './ipad.ts'
import { done, folder, openBrowser, pictures, pretend, start, step, stop } from './program.ts'

await start()
const browser = await openBrowser()
const errors: string[] = []
async function open() {
  const context = await browser.newContext({ viewport: sideways, hasTouch: true, ignoreHTTPSErrors: true })
  context.on('weberror', (e) => errors.push(String(e.error())))
  context.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_CONNECTION/.test(m.text()) && errors.push(m.text()))
  return Ipad.open(context, 'Start')
}

try {
  const pc = await (await browser.newContext({ viewport: { width: 1100, height: 900 } })).newPage()
  pc.setDefaultTimeout(8000)
  const ipad = await open()
  const { page } = ipad
  await pair(pc, page)
  const key = new URL(page.url()).hash.slice(5)
  const tap = async (id: string, on?: string) => ipad.press(await ipad.middle(ipad.tile(id, on)))
  const went = (id: string, how: 'done' | 'failed', on?: string) => ipad.tile(id, on).locator(`[data-state=${how}]`).waitFor({ timeout: 15_000 })

  await step('the starter pages look right', () => looksRight(ipad, ['Shortcuts', 'Start'], 'deck'))

  if (pretend) {
    const expect = async (lines: string[], act: () => Promise<unknown>) => {
      const before = done().length
      await act()
      const start = Date.now()
      while (done().length < before + lines.length && Date.now() - start < 5000) await page.waitForTimeout(20)
      assert.deepEqual(done().slice(before), lines)
    }

    await step('an app, a folder, a website, a shortcut and a system action', async () => {
      await expect(['open calc.exe'], () => tap('ca'))
      await went('ca', 'done')
      await expect(['open shell:Downloads'], () => tap('dl'))
      await expect(['open shell:Personal'], async () => ipad.drag([await ipad.middle(ipad.tile('dl'))], 0, -60))
      await expect(['open https://www.youtube.com'], () => tap('yt'))
      await expect(['lock'], () => tap('lo'))
      await ipad.button('Shortcuts').click()
      await ipad.settled()
      await expect(['press [Code(17), Code(67)]'], () => tap('co', 'Shortcuts'))
      await ipad.button('Start').click()
      await ipad.settled()
    })

    await step('a macro runs all its steps in order, and nothing else runs meanwhile', async () => {
      const typed = ['front notepad.exe', 'press [Code(17), Code(78)]', 'type Written by rustydeck.']
      await expect(typed, () => tap('nn'))
      await went('nn', 'done')
    })

    await step('turning the PC off needs a yes', async () => {
      await tap('pw')
      const folder = page.getByRole('dialog', { name: 'Power' })
      const off = folder.getByRole('button', { name: 'Shut down' })
      await ipad.settled()
      await ipad.press(await ipad.middle(off))
      const question = page.getByRole('dialog', { name: 'Shut down the PC?' })
      await question.waitFor()
      await ipad.settled()
      await page.screenshot({ path: `${pictures}/deck-question.png` })
      await expect([], () => question.getByRole('button', { name: 'Cancel' }).click())
      await ipad.press(await ipad.middle(off))
      await expect(['shut down'], () => question.getByRole('button', { name: 'Shut down the PC' }).click())
      // It worked, so the folder closes by itself
      await folder.waitFor({ state: 'hidden' })
      // Also when somebody leaves out the question
      await expect([], async () => {
        const { answers } = await talk(page, [{ type: 'hello', key }, { type: 'run', n: 5, action: 'shut-down', confirmed: false }])
        assert.deepEqual(answers.find((a) => a.type === 'ran'), { type: 'ran', n: 5, ok: false, reason: 'Not confirmed' })
      })
    })

    await step('the volume follows the finger, and mutes', async () => {
      const volume = ipad.tile('vo').getByRole('slider')
      assert.equal(await ipad.value(volume), 40)
      const track = (await ipad.box(ipad.tile('vo').locator('[data-track]'))).height
      await ipad.drag([await ipad.middle(ipad.tile('vo'))], 0, -track / 4, { steps: 20 })
      const level = await ipad.value(volume)
      assert.ok(level > 55 && level < 70, `${level}`)
      const told = async () => (await talk(page, [{ type: 'hello', key }], 400)).answers.find((a) => a.type === 'volume')!.volume
      // The program looks at the PC's volume every 0.3 s
      await page.waitForTimeout(400)
      assert.equal(Math.round((await told()).level * 100), level)
      await tap('vo')
      await ipad.tile('vo').getByText('Off').waitFor()
      assert.equal((await told()).muted, true)
      await tap('vo')
      await ipad.tile('vo').getByText(String(level)).waitFor()
    })

    await step('while the PC is locked, only the volume and sleep work', async () => {
      const lock = join(folder, 'pretend-locked')
      writeFileSync(lock, '')
      await expect([], async () => {
        await tap('ca')
        await went('ca', 'failed')
        await ipad.tile('ca').getByText('The PC is locked').waitFor()
        await tap('vo')
        await ipad.tile('vo').getByText('Off').waitFor()
        await tap('vo')
        // A folder stays open when something in it fails
        await tap('pw')
        const folder = page.getByRole('dialog', { name: 'Power' })
        await ipad.settled()
        await ipad.press(await ipad.middle(folder.getByRole('button', { name: 'Restart' })))
        await page.getByRole('dialog', { name: 'Restart the PC?' }).getByRole('button', { name: 'Restart the PC' }).click()
        await folder.getByText('The PC is locked').waitFor()
        await page.waitForTimeout(800)
        assert.ok(await folder.isVisible())
        await folder.getByRole('button', { name: 'Close', exact: true }).click()
      })
      await page.screenshot({ path: `${pictures}/deck-locked.png` })
      await expect(['sleep'], () => talk(page, [{ type: 'hello', key }, { type: 'run', n: 1, action: 'sleep', confirmed: false }]))
      rmSync(lock)
    })
  } else {
    await step('real programs open, and real keys are pressed', async () => {
      await tap('no')
      await went('no', 'done')
      assert.match(execFileSync('tasklist', { encoding: 'utf8' }), /notepad\.exe/i)
      await ipad.button('Shortcuts').click()
      await ipad.settled()
      await tap('co', 'Shortcuts')
      await went('co', 'done', 'Shortcuts')
      await ipad.button('Start').click()
      await ipad.settled()
    })
  }

  await step('an action that is not saved does nothing', async () => {
    const before = done()
    const { answers } = await talk(page, [{ type: 'hello', key }, { type: 'run', n: 1, action: 'calc.exe', confirmed: true }])
    assert.equal(answers.find((a) => a.type === 'ran')?.reason, 'This action is gone')
    assert.deepEqual(done(), before)
  })

  const file = () => JSON.parse(readFileSync(join(folder, 'deck.json'), 'utf8'))
  await step('an iPad can use the deck, but never change it', async () => {
    assert.equal(await page.getByRole('button', { name: /Edit/ }).count(), 0)
    // Where a long press started editing before
    await ipad.press(await ipad.emptyPlace(), 700)
    assert.equal(await page.locator('.editing, dialog, .corner').count(), 0)
    const before = file()
    const pages = structuredClone(before.pages)
    pages[0].name = 'Hacked'
    const { answers } = await talk(page, [{ type: 'hello', key }, { type: 'save', pages, wallpaper: before.wallpaper, theme: 'dark', hold: 3, limits: { cpu: [75, 90], gpu: [75, 85] }, actions: {} }])
    const saved = answers.find((a) => a.type === 'saved')!
    assert.equal(saved.ok, false)
    assert.match(saved.reason, /only be changed on the PC/)
    assert.deepEqual(file(), before)
    // And it hears only what the actions are called
    const deck = answers.find((a) => a.type === 'deck')!
    assert.ok(Object.values<Record<string, unknown>>(deck.actions).every((a) => a.name && !('do' in a)), 'only names')
  })

  await step('a change on the PC shows on every iPad, and is still there after a restart', async () => {
    const other = await open()
    await pair(pc, other.page)
    await side(pc).getByRole('button', { name: 'Start' }).click()
    await pc.locator('section[aria-label=Start] [data-tile=ca]').click()
    await pc.getByLabel('Name').fill('Sums ÷')
    for (const one of [ipad, other]) await one.tile('ca').getByText('Sums ÷').waitFor()
    await other.page.context().close()
    const tile = file().pages[0].tiles.find((t: { id: string }) => t.id === 'ca')
    assert.equal(tile.does.tap, 'calculator')

    const before = { place: await ipad.box(ipad.tile('ca')), file: file() }
    await stop()
    await start()
    await page.reload()
    await ipad.tile('ca').getByText('Sums ÷').waitFor()
    assert.deepEqual(await ipad.box(ipad.tile('ca')), before.place)
    assert.deepEqual(file(), before.file)
  })

  await step('an open page notices that the program was replaced', async () => {
    const context = await browser.newContext({ viewport: sideways, hasTouch: true, ignoreHTTPSErrors: true })
    let version: string | undefined
    await context.routeWebSocket(/\/live$/, (ws) => {
      const real = ws.connectToServer()
      real.onMessage((m) => ws.send(version ? String(m).replace(/("version":")[^"]+/, `$1${version}`) : m))
    })
    const old = await context.newPage()
    await old.goto(page.url())
    await old.locator('.tile').first().waitFor()
    await old.evaluate(() => Object.assign(window, { old: true }))
    version = '99.0.0'
    await stop()
    await start()
    await old.waitForFunction(() => !('old' in window), undefined, { timeout: 15_000 })
    await old.locator('.tile').first().waitFor()
    await context.close()
    await page.locator('.app:not(.away)').waitFor({ timeout: 15_000 })
  })

  await step('light or dark comes from the PC', async () => {
    const background = (on = page) => on.locator('.app > .wallpaper .sky').first().evaluate((sky) => getComputedStyle(sky).color)
    await side(pc).getByRole('button', { name: 'Settings' }).click()
    const choose = async (name: string) => {
      await pc.getByRole('button', { name, exact: true }).click()
      await page.locator(`:root[data-theme=${name.toLowerCase()}]`).waitFor()
    }
    await page.emulateMedia({ colorScheme: 'light' })
    await choose('Dark')
    const dark = await background()
    await choose('Light')
    const light = await background()
    assert.notEqual(light, dark)
    await page.emulateMedia({ colorScheme: 'dark' })
    assert.equal(await background(), light, 'light, though the iPad is dark')
    await choose('System')
    assert.equal(await background(), dark)
  })
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await stop()
}
console.log('all good')
