import assert from 'node:assert/strict'
import type { BrowserContext, CDPSession, Locator, Page } from 'playwright-core'
import { deck, home, pictures } from './program.ts'

type Point = { x: number; y: number }
export const sideways = { width: 1366, height: 992 }
export const upright = { width: 1024, height: 1334 }

/** An iPad of the owner's size, used with real touches. */
export class Ipad {
  readonly page: Page
  /** The first page of the deck */
  readonly home: string
  private readonly session: CDPSession
  private constructor(page: Page, session: CDPSession, home: string) {
    this.page = page
    this.session = session
    this.home = home
  }
  static async open(context: BrowserContext, home: string) {
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    return new Ipad(page, await context.newCDPSession(page), home)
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

  tile(id: string, on = this.home) {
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
  /** Somewhere on the first page without a tile: the floor lies under the finger there. */
  async emptyPlace(): Promise<Point> {
    await this.settled()
    const found = await this.page.locator(`section[aria-label="${this.home}"]`).evaluate((section) => {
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

/** Looks at pages in light and dark, sideways and upright. Nothing may overlap or be cut off. */
export async function looksRight(ipad: Ipad, pages: string[], name: string) {
  const { page } = ipad
  for (const [view, size] of Object.entries({ sideways, upright })) {
    await page.setViewportSize(size)
    for (const theme of ['light', 'dark']) {
      await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme)
      for (const where of pages) {
        await ipad.button(where).click()
        assert.equal(await ipad.shown(), where)
        await page.screenshot({ path: `${pictures}/${name}-${where}-${view}-${theme}.png`.toLowerCase() })
        const wrong = await page.locator(`section[aria-label="${where}"]`).evaluate((section) => {
          // The widest time, whatever time it is
          for (const time of section.querySelectorAll('.clock strong')) time.firstChild!.nodeValue = '00:00'
          const outer = section.getBoundingClientRect()
          const boxes = [...section.querySelectorAll('[data-tile]')].map((t) => t.getBoundingClientRect())
          const crossing = boxes.some((a, i) =>
            boxes.some((b, j) => i < j && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1))
          // A song may be longer than any tile, and ends in dots. So may the name of an app
          const texts = [...section.querySelectorAll('strong, .label, .number, b, .one-line')].filter((t) => !t.closest('.song, .app-chip')).filter((t) => {
            const tile = (t.closest('.tile, .channel, .column') ?? section).getBoundingClientRect()
            const box = t.getBoundingClientRect()
            return box.width && (box.right > tile.right + 1 || box.left < tile.left - 1 || t.scrollWidth > t.clientWidth + 2)
          })
          const buttons = [...section.querySelectorAll('.transport button')].filter((b) => {
            const [tile, box] = [b.closest('.tile')!.getBoundingClientRect(), b.getBoundingClientRect()]
            return box.width && (box.right > tile.right || box.left < tile.left || box.bottom > tile.bottom)
          })
          // The picture of a song stays above or beside its name
          const overlap = (a: DOMRect, b: DOMRect) => a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1
          const box = (e: Element) => e.getBoundingClientRect()
          const covered = [...section.querySelectorAll('.music')].filter((m) => {
            const [a, b] = ['.cover img', '.song'].map((c) => m.querySelector(c))
            return a && b && overlap(box(a), box(b))
          }).map(() => 'the song')
          // Nothing in a PC stat covers anything else, or leaves its tile
          for (const stat of section.querySelectorAll('.stat')) {
            const name = `${stat.closest('[data-tile]')!.getAttribute('data-tile')} ${stat.className}`
            const parts = [...stat.querySelectorAll('.stat-title, .stat-main strong, .stat-chip, .stat-ring, .stat-rows > div, .stat-lanes > div')].map(box).filter((b) => b.width)
            if (!parts.length) covered.push(`${name} is empty`)
            if (parts.some((a, i) => parts.some((b, j) => i < j && overlap(a, b)))) covered.push(name)
            const tile = box(stat.closest('.tile')!)
            if (parts.some((b) => b.left < tile.left || b.right > tile.right || b.top < tile.top || b.bottom > tile.bottom)) covered.push(`${name} leaves its tile`)
            // A lane or row is as high as it can be, but its text may still be higher
            for (const lane of stat.querySelectorAll('.stat-lanes > div, .stat-ring')) {
              const inside = [...lane.querySelectorAll('.stat-what, strong, b, .stat-part')].map(box).filter((b) => b.width)
              if (inside.some((b) => b.top < box(lane).top - 1 || b.bottom > box(lane).bottom + 1)) covered.push(`${name} is too low for its text`)
            }
            if ([...stat.querySelectorAll('.stat-ring')].some((ring) => overlap(box(ring.querySelector('div')!), box(ring.querySelector('.stat-part')!)))) covered.push(`${name} has a name over its number`)
          }
          return {
            covered,
            outside: boxes.some((b) => b.right > outer.right + 1 || b.bottom > outer.bottom + 1),
            crossing,
            cut: [...texts.map((t) => t.textContent), ...buttons.map((b) => b.ariaLabel)],
          }
        })
        assert.deepEqual(wrong, { covered: [], outside: false, crossing: false, cut: [] }, `${where}, ${view}, ${theme}`)
      }
    }
  }
  await page.setViewportSize(sideways)
  await ipad.settled()
}

/** The rows on the left of the PC's window. */
export const side = (pc: Page) => pc.getByRole('navigation', { name: 'rustydeck' })

/** Makes a code in the PC's window, and gives it. */
export async function makeCode(pc: Page) {
  if (!pc.url().startsWith(home)) await pc.goto(`${home}/pc`)
  await side(pc).getByRole('button', { name: 'Add an iPad' }).click()
  return (await pc.locator('.digits').textContent())!
}

/** Pairs a new iPad the way the owner does, and closes the explanation about the Home Screen. */
export async function pair(pc: Page, ipad: Page) {
  const code = await makeCode(pc)
  await ipad.goto(`${deck}/`)
  await ipad.getByLabel('Code from the PC').fill(code)
  await ipad.getByRole('dialog', { name: 'Put rustydeck on your Home Screen' }).getByRole('button', { name: 'OK' }).click()
  await pc.getByText('is paired', { exact: false }).first().waitFor()
  await pc.getByRole('button', { name: 'Done' }).click()
}

type Said = { type: string } & Record<string, any>

/** Talks to the program without the deck in between, as a stranger could. Gives all answers until it hangs up, or `ms` have passed. */
export const talk = (page: Page, messages: object[], ms = 1200) =>
  page.evaluate(
    ({ messages, ms }) =>
      new Promise<{ answers: Said[]; closed: boolean }>((done) => {
        const answers: Said[] = []
        const socket = new WebSocket(`wss://${location.host}/live`)
        socket.onopen = () => messages.forEach((m) => socket.send(JSON.stringify(m)))
        socket.onmessage = (e) => answers.push(JSON.parse(e.data))
        socket.onclose = () => done({ answers, closed: true })
        setTimeout(() => {
          done({ answers, closed: false })
          socket.close()
        }, ms)
      }),
    { messages, ms },
  )
