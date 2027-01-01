// The three designs, used with real touches in a real browser the size of the owner's iPad.
import assert from 'node:assert/strict'
import type { BrowserContext, CDPSession, Locator, Page } from 'playwright-core'
import { home, openBrowser, pictures, start, step, stop } from './program.ts'

type Point = { x: number; y: number }
const sideways = { width: 1366, height: 992 }
const upright = { width: 1024, height: 1334 }
const designs = ['Glass', 'Console', 'Blocks']

class Ipad {
  readonly page: Page
  private readonly session: CDPSession
  private constructor(page: Page, session: CDPSession) {
    this.page = page
    this.session = session
  }
  static async open(context: BrowserContext) {
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    return new Ipad(page, await context.newCDPSession(page))
  }

  private send(type: 'touchStart' | 'touchMove' | 'touchEnd', points: Point[]) {
    return this.session.send('Input.dispatchTouchEvent', { type, touchPoints: points.map((p, id) => ({ ...p, id })) })
  }
  /** One finger for each start, all moving by the same distance. */
  async drag(from: Point[], dx: number, dy: number, { steps = 8, hold = 0 } = {}) {
    await this.send('touchStart', from)
    if (hold) await this.page.waitForTimeout(hold)
    for (let i = 1; i <= steps; i++) {
      await this.send('touchMove', from.map(({ x, y }) => ({ x: x + (dx * i) / steps, y: y + (dy * i) / steps })))
      await this.page.waitForTimeout(16)
    }
    await this.send('touchEnd', [])
  }
  async press(where: Point, ms = 30) {
    await this.send('touchStart', [where])
    await this.page.waitForTimeout(ms)
    await this.send('touchEnd', [])
  }

  tile(id: string, on = 'Desk') {
    return this.page.locator(`section[aria-label="${on}"] [data-tile="${id}"]`)
  }
  button(name: string) {
    return this.page.locator('nav').getByRole('button', { name, exact: true })
  }
  async middle(what: Locator): Promise<Point> {
    const box = (await what.boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  /** Waits until nothing moves any more. */
  async settled() {
    await this.page.evaluate(async () => {
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame)
      const ends = document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity)
      await Promise.allSettled(ends.map((a) => a.finished))
    })
  }
  async box(what: Locator) {
    await this.settled()
    return (await what.boundingBox())!
  }
  /** Somewhere on the Desk page without a tile: the floor lies under the finger there. */
  async emptyPlace(): Promise<Point> {
    await this.settled()
    const found = await this.page.locator('section[aria-label=Desk]').evaluate((section) => {
      const { width, height, x, y } = section.getBoundingClientRect()
      for (let down = y + height - 70; down > y; down -= 40)
        for (let right = x + width - 70; right > x; right -= 40)
          if (document.elementFromPoint(right, down)?.classList.contains('floor')) return { x: right, y: down }
      return null
    })
    assert.ok(found, 'the page is full')
    return found
  }
  value = (slider: Locator) => slider.getAttribute('aria-valuenow').then(Number)
  /** The page that is fully in view. */
  async shown() {
    await this.settled()
    return this.page.locator('section.page:not([inert])').getAttribute('aria-label')
  }
}

await start()
const browser = await openBrowser()
const errors: string[] = []
async function context(viewport = sideways) {
  const made = await browser.newContext({ viewport, hasTouch: true })
  made.on('weberror', (e) => errors.push(String(e.error())))
  // The browser also reports here what the security rules of the page refuse
  made.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  return made
}

async function use(name: string) {
  const own = await context()
  const ipad = await Ipad.open(own)
  const { page } = ipad
  const check = (what: string, run: () => Promise<unknown>) => step(`${name}: ${what}`, run)
  await page.goto(`${home}/#key=abc`)
  await page.locator('.card', { hasText: name }).click()
  await ipad.tile('discord').waitFor()

  await check('the key stays in the address', async () => assert.equal(new URL(page.url()).hash, '#key=abc'))

  await check('a tap shows that it worked, and a failure looks different', async () => {
    await ipad.press(await ipad.middle(ipad.tile('discord')))
    await ipad.tile('discord').locator('[data-state=done]').waitFor()
    await ipad.press(await ipad.middle(ipad.tile('backup')))
    await ipad.tile('backup').locator('[data-state=failed]').waitFor()
    await page.getByText('No drive found').first().waitFor()
  })

  await check('hold, swipe up and swipe down are actions of their own', async () => {
    const discord = await ipad.middle(ipad.tile('discord'))
    await ipad.press(discord, 600)
    await page.getByText('Restart Discord').first().waitFor()
    await ipad.drag([discord], 0, -60)
    await page.getByText('Mute in Discord').first().waitFor()
    await ipad.drag([discord], 0, 60)
    await page.getByText('Deafen in Discord').first().waitFor()
    await page.locator('[data-state]').first().waitFor({ state: 'detached' })
  })

  await check('sideways changes the page, also from a tile or a fader, and does nothing else', async () => {
    const volume = ipad.tile('volume').getByRole('slider')
    const before = await ipad.value(volume)
    await ipad.drag([await ipad.middle(ipad.tile('discord'))], -300, 20)
    assert.equal(await ipad.shown(), 'Game')
    await ipad.drag([await ipad.middle(ipad.tile('clip', 'Game'))], 300, 20)
    assert.equal(await ipad.shown(), 'Desk')
    await ipad.drag([await ipad.middle(ipad.tile('volume'))], -300, 20)
    assert.equal(await ipad.shown(), 'Game')
    assert.equal(await page.locator('[data-state]').count(), 0)
    await ipad.button('Desk').click()
    assert.equal(await ipad.shown(), 'Desk')
    assert.equal(await ipad.value(volume), before)
  })

  await check('a fader follows the finger, and a dial turns', async () => {
    const volume = ipad.tile('volume').getByRole('slider')
    const track = (await ipad.box(ipad.tile('volume').locator('[data-track], .tile').last())).height
    await ipad.drag([await ipad.middle(ipad.tile('volume'))], 0, track / 2, { steps: 20 })
    const value = await ipad.value(volume)
    assert.ok(value > 25 && value < 40, `80 minus half the way is not ${value}`)

    const light = ipad.tile('light').getByRole('slider')
    const centre = await ipad.middle(ipad.tile('light').locator('[data-track], [role=slider]').last())
    const before = await ipad.value(light)
    await ipad.drag([{ x: centre.x, y: centre.y - 60 }], 50, 30)
    assert.ok((await ipad.value(light)) > before + 10, 'clockwise is more')
    assert.equal(await ipad.shown(), 'Desk')
  })

  await check('a folder opens and closes', async () => {
    await ipad.press(await ipad.middle(ipad.tile('games')))
    await page.getByRole('dialog', { name: 'Games' }).waitFor()
    await ipad.settled()
    await page.screenshot({ path: `${pictures}/${name}-folder.png` })
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  })

  await check('the music can be paused and skipped', async () => {
    const media = ipad.tile('media')
    await media.getByText('Low Tide').waitFor()
    await media.getByRole('button', { name: 'Next' }).click()
    await media.getByText('Copper Wire').waitFor()
    await media.getByRole('button', { name: 'Pause' }).click()
    await media.getByRole('button', { name: 'Play' }).waitFor()
  })

  await check('two faders move at once in the mixer, and mute works', async () => {
    await ipad.button('Mixer').click()
    assert.equal(await ipad.shown(), 'Mixer')
    const mixer = page.locator('section[aria-label=Mixer]')
    const faders = ['Game', 'Mic'].map((n) => mixer.getByRole('slider', { name: n, exact: true }))
    const before = await Promise.all(faders.map(ipad.value))
    await ipad.drag(await Promise.all(faders.map((f) => ipad.middle(f))), 0, 150)
    const after = await Promise.all(faders.map(ipad.value))
    assert.ok(after.every((v, i) => v < before[i]! - 15), `${before} became ${after}`)
    await mixer.getByRole('button', { name: 'Mute Chat' }).click()
    assert.equal(await mixer.getByRole('button', { name: 'Mute Chat' }).getAttribute('aria-pressed'), 'true')
    await page.screenshot({ path: `${pictures}/${name}-mixer.png` })
    assert.equal(await ipad.button('Edit').isDisabled(), true)
  })

  await check('editing: hold, move, resize, undo, rename, duplicate and delete', async () => {
    await ipad.button('Desk').click()
    await ipad.settled()
    const desk = page.locator('section[aria-label=Desk]')
    const empty = await ipad.emptyPlace()
    await ipad.press(empty, 600)
    await ipad.button('Done').waitFor()

    const discord = ipad.tile('discord')
    const start = await ipad.box(discord)
    const free = await ipad.emptyPlace()
    const from = await ipad.middle(discord)
    await ipad.drag([from], free.x - from.x, free.y - from.y)
    const there = await ipad.box(discord)
    assert.ok(there.x < free.x && free.x < there.x + there.width && there.y < free.y && free.y < there.y + there.height, `${JSON.stringify(there)} is not at ${JSON.stringify(free)}`)
    assert.equal(await ipad.shown(), 'Desk')
    await ipad.button('Undo').click()
    assert.ok(Math.abs((await ipad.box(discord)).x - start.x) < 2, 'undo puts it back')

    await ipad.drag([await ipad.middle(discord.locator('.corner'))], start.width, 0)
    assert.ok((await ipad.box(discord)).width > start.width * 1.8, 'wider')
    await page.getByLabel('Name').fill('Chat app')
    await discord.getByText('Chat app').first().waitFor()
    await ipad.settled()
    await page.screenshot({ path: `${pictures}/${name}-edit.png` })
    await ipad.button('Undo').click()
    await ipad.button('Undo').click()
    assert.equal(await discord.getByText('Chat app').count(), 0)
    assert.ok(Math.abs((await ipad.box(discord)).width - start.width) < 2)

    const count = await desk.locator('[data-tile]').count()
    await ipad.press(await ipad.middle(discord))
    await page.getByRole('button', { name: 'Duplicate' }).click()
    assert.equal(await desk.locator('[data-tile]').count(), count + 1)
    await page.getByRole('button', { name: 'Delete' }).click()
    assert.equal(await desk.locator('[data-tile]').count(), count)
    await ipad.button('Done').click()
    await ipad.press(await ipad.middle(ipad.tile('discord')))
    await ipad.tile('discord').locator('[data-state]').waitFor()
  })

  await check('light and dark, sideways and upright: nothing overlaps or is cut off', async () => {
    for (const [view, size] of Object.entries({ sideways, upright })) {
      await page.setViewportSize(size)
      for (const theme of ['Light', 'Dark']) {
        await page.getByRole('button', { name: theme, exact: true }).click()
        for (const where of ['Desk', 'Game', 'Mixer']) {
          await ipad.button(where).click()
          assert.equal(await ipad.shown(), where)
          await page.screenshot({ path: `${pictures}/${name}-${where}-${view}-${theme}.png`.toLowerCase() })
          const wrong = await page.locator(`section[aria-label=${where}]`).evaluate((section) => {
            const outer = section.getBoundingClientRect()
            const boxes = [...section.querySelectorAll('[data-tile]')].map((t) => t.getBoundingClientRect())
            const crossing = boxes.some((a, i) =>
              boxes.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1))
            const texts = [...section.querySelectorAll('strong, .label, .number, b, .one-line')].filter((t) => {
              const tile = (t.closest('.tile, .channel, .column') ?? section).getBoundingClientRect()
              const box = t.getBoundingClientRect()
              return box.width && (box.right > tile.right + 1 || box.left < tile.left - 1 || t.scrollWidth > t.clientWidth + 2)
            })
            return {
              outside: boxes.some((b) => b.right > outer.right + 1 || b.bottom > outer.bottom + 1),
              crossing,
              cut: texts.map((t) => t.textContent),
            }
          })
          assert.deepEqual(wrong, { outside: false, crossing: false, cut: [] }, `${where}, ${view}, ${theme}`)
        }
      }
    }
  })

  await check('it opens again where it was left', async () => {
    await page.reload()
    await ipad.tile('discord').waitFor()
    assert.equal(await page.locator('.chooser-bar [aria-current]').textContent(), name)
    await page.getByRole('button', { name: 'Hide this bar' }).click()
    await page.getByRole('button', { name: 'Show the bar' }).click()
    await page.getByRole('button', { name: 'All designs' }).click()
    await page.getByRole('heading', { name: 'Three designs' }).waitFor()
  })
  await own.close()
}

try {
  // At the same time: each has its own browser window
  const results = await Promise.allSettled(designs.map(use))
  const failed = results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []))
  for (const reason of failed) console.error(reason)
  assert.equal(failed.length, 0)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await stop()
}
console.log('all good')
