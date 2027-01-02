// The example page: the design and every kind of touch, with a pretend PC behind it. No pairing, because it controls nothing.
import assert from 'node:assert/strict'
import { Ipad, looksRight, sideways } from './ipad.ts'
import { deck, openBrowser, pictures, start, step, stop } from './program.ts'

await start()
const browser = await openBrowser()
const errors: string[] = []
async function context() {
  const made = await browser.newContext({ viewport: sideways, hasTouch: true, ignoreHTTPSErrors: true })
  made.on('weberror', (e) => errors.push(String(e.error())))
  // The browser also reports here what the security rules of the page refuse
  made.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  return made
}

try {
  const own = await context()
  const ipad = await Ipad.open(own, 'Desk')
  const { page } = ipad
  await page.goto(`${deck}/example`)
  await ipad.tile('discord').waitFor()

  await step('a tap shows that it worked, and a failure looks different', async () => {
    await ipad.press(await ipad.middle(ipad.tile('discord')))
    await ipad.tile('discord').locator('[data-state=done]').waitFor()
    await ipad.press(await ipad.middle(ipad.tile('backup')))
    await ipad.tile('backup').locator('[data-state=failed]').waitFor()
    await page.getByText('No drive found').first().waitFor()
  })

  await step('hold, swipe up and swipe down are actions of their own', async () => {
    const discord = await ipad.middle(ipad.tile('discord'))
    const ring = (id: string) => ipad.tile(id).locator('.holding')
    /** How much of the line around the tile is there, from 0 to 1 */
    const drawn = () => ring('discord').locator('rect').evaluate((line) => 1 - parseFloat(getComputedStyle(line).strokeDashoffset))
    const held = ipad.press(discord, 1400)
    await ring('discord').waitFor()
    await page.waitForFunction(() => parseFloat(getComputedStyle(document.querySelector('.holding rect')!).strokeDashoffset) < 0.6)
    await page.screenshot({ path: `${pictures}/example-hold.png` })
    await page.locator('.holding[data-holding=done]').waitFor()
    assert.equal(await drawn(), 1, 'the line is closed when the hold counts')
    await held
    await page.getByText('Restart Discord').first().waitFor()
    await ipad.drag([discord], 0, -60)
    await page.getByText('Mute in Discord').first().waitFor()
    await ipad.drag([discord], 0, 60)
    await page.getByText('Deafen in Discord').first().waitFor()
    assert.equal(await ring('discord').count(), 0, 'a swipe is no hold')
    await page.locator('[data-state]').first().waitFor({ state: 'detached' })
    // Let go too early: neither the hold nor the tap
    await ipad.press(discord, 700)
    await page.waitForTimeout(150)
    assert.equal(await page.locator('[data-state]').count(), 0, 'nothing ran')
    assert.equal(await ring('discord').count(), 0, 'and the line is gone')
    // This one has nothing for holding, so it promises nothing
    const plain = ipad.press(await ipad.middle(ipad.tile('backup')), 400)
    await page.waitForTimeout(200)
    assert.equal(await ring('backup').count(), 0)
    await plain
    await page.locator('[data-state]').first().waitFor({ state: 'detached' })
  })

  await step('with less movement, a hold still shows', async () => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const look = () => ipad.tile('discord').locator('.holding rect').evaluate((line) => [getComputedStyle(line).strokeDashoffset, getComputedStyle(line).opacity])
    const held = ipad.press(await ipad.middle(ipad.tile('discord')), 1400)
    await page.locator('.holding[data-holding=waiting]').waitFor()
    assert.deepEqual(await look(), ['0px', '0.45'])
    await page.locator('.holding[data-holding=done]').waitFor()
    assert.deepEqual(await look(), ['0px', '1'])
    await held
    await page.locator('[data-state]').first().waitFor({ state: 'detached' })
    await page.emulateMedia({ reducedMotion: null })
  })

  await step('sideways changes the page, also from a tile or a fader, and does nothing else', async () => {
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

  await step('a fader follows the finger, and a dial turns', async () => {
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

  await step('a folder opens and closes', async () => {
    await ipad.press(await ipad.middle(ipad.tile('games')))
    await page.getByRole('dialog', { name: 'Games' }).waitFor()
    await ipad.settled()
    await page.screenshot({ path: `${pictures}/example-folder.png` })
    await page.getByRole('button', { name: 'Close', exact: true }).click()
    await page.getByRole('dialog').waitFor({ state: 'detached' })
  })

  await step('the music can be paused and skipped', async () => {
    const media = ipad.tile('media')
    await media.getByText('Low Tide').waitFor()
    await media.getByRole('button', { name: 'Next' }).click()
    await media.getByText('Copper Wire').waitFor()
    await media.getByRole('button', { name: 'Pause' }).click()
    await media.getByRole('button', { name: 'Play' }).waitFor()
  })

  await step('two faders move at once in the mixer, and mute works', async () => {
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
    await page.screenshot({ path: `${pictures}/example-mixer.png` })
  })

  await step('light and dark, sideways and upright: nothing overlaps or is cut off', () => looksRight(ipad, ['Desk', 'Game', 'Mixer'], 'example'))
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await stop()
}
console.log('all good')
