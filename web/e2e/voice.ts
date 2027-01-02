// Strip, the tile for the call in Discord: connecting it on the PC, and using it on the iPad. Discord itself is a pretend one.
import assert from 'node:assert/strict'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { APPLICATION, discord, ME, somebody } from './discord.ts'
import { Ipad, looksRight, pair, side, sideways, talk } from './ipad.ts'
import { folder, openBrowser, pictures, pretend, start, step, stop } from './program.ts'

await discord.start()
await start()
const browser = await openBrowser()
const errors: string[] = []
async function open(hasTouch = true) {
  const context = await browser.newContext({ viewport: hasTouch ? sideways : { width: 1600, height: 950 }, hasTouch, ignoreHTTPSErrors: true })
  context.on('weberror', (e) => errors.push(String(e.error())))
  context.on('console', (m) => m.type() === 'error' && !/WebSocket|ERR_CONNECTION|status of 40[134]/.test(m.text()) && errors.push(m.text()))
  return context
}
async function until(fits: () => boolean, what: string, ms = 8000) {
  const start = Date.now()
  while (!fits()) {
    if (Date.now() - start > ms) assert.fail(`it took too long until ${what}`)
    await new Promise((r) => setTimeout(r, 20))
  }
}
const [squad, quiet, direct] = discord.channels as [any, any, any]
const mira = somebody(1, 'Mira', 'a_0123456789abcdef')
const tobi = somebody(2, 'Tobi')
const juno = somebody(3, 'Juno')

try {
  const desk = await Ipad.open(await open(false), 'Start')
  const pc = desk.page
  const ipad = await Ipad.open(await open(), 'Start')
  const { page } = ipad
  await pair(pc, page)
  const key = new URL(page.url()).hash.slice(5)
  const strip = page.locator('section.page:not([inert]) .voice')
  const button = (name: string) => strip.getByRole('button', { name, exact: true })
  const tap = async (what: ReturnType<typeof button>) => ipad.press(await ipad.box(what).then((b) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 })))
  const says = (text: string) => strip.getByText(text, { exact: true }).waitFor()
  const look = async (name: string, on = page) => {
    await ipad.settled()
    await on.screenshot({ path: `${pictures}/voice-${name}.png` })
  }
  const face = (name: string) => strip.locator('.person', { hasText: name })
  const settings = pc.getByRole('region', { name: 'Discord' })
  const connect = async (application = APPLICATION) => {
    await settings.getByLabel('Application ID').fill(application)
    await settings.getByRole('button', { name: 'Connect Discord', exact: true }).click()
  }
  const wishes = () => discord.asked.filter((a) => /^SE(T|LECT)_/.test(a.cmd))

  await step('the tile comes from the list on the PC, as wide as there is room for', async () => {
    await side(pc).getByRole('button', { name: 'Add a page' }).click()
    await pc.getByRole('dialog').getByRole('button', { name: /^Empty/ }).click()
    const add = pc.getByRole('dialog').getByRole('button', { name: /^Add/ })
    if (await add.count()) await add.click()
    await side(pc).getByRole('button', { name: 'Discord call' }).click()
    await pc.getByText('Now connect Discord').waitFor()
    const name = await pc.locator('header h1').innerText()
    await ipad.button(name).click()
    await says('Connect it on the PC, in the settings')
    const saved = JSON.parse(readFileSync(join(folder, 'deck.json'), 'utf8')).pages.find((p: any) => p.name === name)
    assert.deepEqual([saved.tiles[0].kind, Object.values<any>(saved.wide)[0].w, Object.values<any>(saved.tall)[0].w], ['voice', 6, 6])
    await look('off')
  })

  await step('what can go wrong while connecting is explained', async () => {
    await side(pc).getByRole('button', { name: 'Settings' }).click()
    await look('settings', pc)
    await connect('hello')
    await pc.getByText('An Application ID is a number').waitFor()
    await connect()
    await settings.getByRole('alert').getByText('Open Discord on this PC first').waitFor()
    await discord.open()
    await connect('999999999999999999')
    await settings.getByRole('alert').getByText("Discord doesn't know this Application ID").waitFor()
    discord.tester = false
    await connect()
    await settings.getByRole('alert').getByText('add yourself under App Testers').waitFor()
    discord.tester = true
    await connect()
    await until(() => discord.asking, 'Discord asks')
    await settings.getByText('Look at Discord now').waitFor()
    await says('Say yes in Discord on the PC')
    discord.say(false)
    await settings.getByRole('alert').getByText('Discord gave no access').waitFor()
    discord.refuses = 'invalid_client'
    await connect()
    await until(() => discord.asking, 'Discord asks')
    discord.say(true)
    await settings.getByRole('alert').getByText('turn on Public Client').waitFor()
    discord.refuses = null
    await connect()
    await until(() => discord.asking, 'Discord asks')
    await settings.getByRole('button', { name: 'Cancel' }).click()
    await settings.getByRole('button', { name: 'Connect Discord' }).waitFor()
    assert.equal(discord.given, 0)
  })

  await step('with a yes in Discord, the call shows: names, a picture, and who talks', async () => {
    squad.people = [mira, tobi]
    discord.go(squad.id)
    await connect()
    await until(() => discord.asking, 'Discord asks')
    discord.say(true)
    await settings.getByText('Connected.', { exact: true }).waitFor({ timeout: 2500 })
    await look('connected', pc)
    await says('Evening squad')
    await says('Raccoon Club')
    await face('Mira').locator('img').waitFor()
    assert.deepEqual(discord.faces, [`/avatars/${mira.id}/${mira.avatar}.png?size=128`])
    assert.equal(await face('Tobi').locator('.face').innerText(), 'T')
    await face('You').waitFor()
    discord.talks(mira, true)
    await strip.locator('.person:has-text("Mira") .talking').waitFor()
    tobi.self_mute = true
    discord.changes(tobi)
    await face('Tobi').locator('i').waitFor()
    discord.comes(juno)
    await face('Juno').waitFor()
    await look('strip')
    discord.talks(mira, false)
    await strip.locator('.talking').waitFor({ state: 'detached' })
    discord.goes(juno)
    await face('Juno').waitFor({ state: 'detached' })
  })

  await step('mute and deafen, from the iPad and in Discord, as Discord does it', async () => {
    const pressed = (name: string, on: boolean) => strip.locator(`[aria-label=${name}][aria-pressed=${on}]`).waitFor()
    await tap(button('Mute'))
    await pressed('Mute', true)
    assert.equal(discord.mute, true)
    await face('You').locator('i').waitFor()
    await tap(button('Deafen'))
    await pressed('Deafen', true)
    await pressed('Mute', true)
    await look('deafened')
    // Who wants to speak also wants to hear
    await tap(button('Mute'))
    await pressed('Deafen', false)
    await pressed('Mute', false)
    assert.deepEqual([discord.mute, discord.deaf], [false, false])
    discord.settings({ mute: true })
    await pressed('Mute', true)
    discord.settings({ mute: false })
    await pressed('Mute', false)
  })

  await step('a tap on a face opens its loudness, and the finger changes it', async () => {
    await tap(face('You'))
    await tap(face('Tobi'))
    const panel = page.getByRole('dialog', { name: 'How loud Tobi is' })
    const slider = panel.getByRole('slider')
    assert.equal(await slider.getAttribute('aria-valuetext'), '100')
    await ipad.settled()
    const line = await ipad.box(panel.locator('[data-track]'))
    const before = wishes().length
    await ipad.drag([{ x: line.x + line.width / 2, y: line.y }], -line.width / 4, 0, { steps: 30 })
    const now = Number(await slider.getAttribute('aria-valuetext'))
    assert.ok(now > 45 && now < 60, `${now}`)
    await until(() => tobi.volume === now, 'Discord has the last one')
    const sent = wishes().length - before
    assert.ok(sent > 2 && sent < 12, `${sent} changes for one movement`)
    await look('loudness')
    // It stays there when the finger has long been gone
    await page.waitForTimeout(800)
    assert.equal(await slider.getAttribute('aria-valuetext'), String(now))
    await panel.getByRole('button', { name: 'Back to 100' }).click()
    await until(() => tobi.volume === 100, 'it is as loud as before')
    // A tap beside it closes it, and nothing else
    await page.touchscreen.tap(20, 20)
    await panel.waitFor({ state: 'hidden' })
    assert.equal(mira.volume, 100)
  })

  await step('Live stands only on the owner, and only while the screen is shared', async () => {
    discord.shares(true)
    await face('You').getByText('Live').waitFor()
    assert.equal(await strip.getByText('Live').count(), 1)
    await look('live')
    discord.shares(false)
    await strip.getByText('Live').waitFor({ state: 'detached' })
  })

  await step('Leave, and Join goes back to the last channel in a server', async () => {
    await tap(button('Leave'))
    await says('Not in a call')
    await says('Evening squad · Raccoon Club')
    assert.equal(discord.here, null)
    // Not cut off
    assert.ok(await page.locator('.voice .title .soft').evaluate((words) => words.scrollWidth <= words.clientWidth))
    await look('not-in-a-call')
    await tap(button('Join'))
    await says('Evening squad')
    await says('Raccoon Club · 0 min')
    assert.equal(discord.here, squad.id)
  })

  await step('a private call is named after the other person, and Join never calls anybody', async () => {
    direct.people = [juno]
    discord.go(direct.id)
    await says('Private call · 0 min')
    assert.equal(await strip.locator('.title strong').innerText(), 'Juno')
    await look('private')
    discord.goes(juno)
    await face('Juno').waitFor({ state: 'detached' })
    assert.equal(await strip.locator('.title strong').innerText(), 'Juno')
    discord.go(null)
    await says('Evening squad · Raccoon Club')
    await tap(button('Join'))
    await until(() => discord.here === squad.id, 'it joined the server')
  })

  await step('in a full call, everybody can be reached', async () => {
    const more = Array.from({ length: 12 }, (_, n) => somebody(10 + n, `Guest ${n + 1}`))
    for (const one of more) discord.comes(one)
    const rest = button('How loud everybody is')
    await rest.waitFor()
    await rest.getByText('+11').waitFor()
    assert.equal(await strip.locator('.person').count(), 5)
    discord.shares(true)
    await rest.getByText('Live').waitFor()
    discord.shares(false)
    await look('full')
    await tap(rest)
    const panel = page.getByRole('dialog', { name: 'How loud everybody is' })
    assert.equal(await panel.getByRole('slider').count(), 14)
    await look('everybody')
    await panel.getByRole('button', { name: 'Done' }).click()
    for (const one of more) discord.goes(one)
    await rest.waitFor({ state: 'detached' })
  })

  await step('another channel: nothing of the old one stays', async () => {
    quiet.people = [juno]
    discord.go(quiet.id)
    await says('Quiet corner')
    assert.equal(await strip.locator('.person').count(), 2)
    discord.talks(juno, true)
    await strip.locator('.person:has-text("Juno") .talking').waitFor()
    discord.go(squad.id)
    await says('Evening squad')
  })

  if (pretend) {
    await step('while the PC is locked, the call can be seen but not changed', async () => {
      const lock = join(folder, 'pretend-locked')
      writeFileSync(lock, '')
      const before = wishes().length
      for (const name of ['Mute', 'Deafen', 'Leave']) await tap(button(name))
      await page.getByText('The PC is locked.').waitFor()
      assert.equal(wishes().length, before)
      rmSync(lock)
    })
  }

  await step('only a paired iPad hears about the call, and none gets a key', async () => {
    const loud = { type: 'voice', n: 1, wish: { do: 'loud', person: ME, volume: 0 } }
    const { answers } = await talk(page, [{ type: 'hello', key }, loud, { ...loud, n: 2, wish: { do: 'loud', person: '5', volume: 500 } }])
    assert.deepEqual(answers.filter((a) => a.type === 'ran').map((a) => a.ok), [false, false])
    assert.ok(answers.some((a) => a.type === 'voice' && a.voice.call.title === 'Evening squad'))
    assert.ok(!JSON.stringify(answers).includes('secret-'))
    const stranger = await talk(page, [{ type: 'hello', key: 'wrong' }, loud])
    assert.ok(stranger.closed && !JSON.stringify(stranger.answers).includes('Mira'))
    const ask = (path: string, more: RequestInit = {}) => page.evaluate(({ path, more }) => fetch(path, more).then((r) => r.status), { path, more })
    const mine = { headers: { authorization: `Bearer ${key}` } }
    assert.equal(await ask('/api/pc/discord', { method: 'DELETE', ...mine }), 404)
    assert.equal(await ask(`/api/face/${mira.id}/${mira.avatar}`), 401)
    assert.equal(await ask(`/api/face/${mira.id}/${mira.avatar}`, mine), 200)
    assert.equal(await ask(`/api/face/${juno.id}/abc`, mine), 404)
    assert.equal(discord.faces.length, 1, 'the PC fetches only who is in the call')
    const info = await pc.evaluate(() => fetch('/api/pc').then((r) => r.text()))
    assert.ok(!info.includes('secret-'))
  })

  await step('small, tall and upright, in light and dark', async () => {
    const name = (await ipad.shown())!
    await side(pc).getByRole('button', { name, exact: true }).first().click()
    const sizes: [string, number, number][] = [['strip', 6, 1], ['small', 2, 1], ['middle', 4, 1], ['square', 2, 2], ['large', 4, 2]]
    for (const [size, w, h] of sizes) {
      await pc.locator('section.page:not([inert]) .grip').first().click()
      // Upright has its own places
      for (const way of ['Upright', 'Sideways']) {
        await pc.getByRole('button', { name: way, exact: true }).click()
        await desk.settled()
        for (const [side, n] of [['Width', w], ['Height', h]] as const) {
          await pc.locator('.panel').getByLabel(side).fill(String(n))
          await pc.locator('.panel').getByLabel(side).press('Enter')
        }
      }
      await strip.and(page.locator(`[data-look=${{ strip: 'strip', small: 'small', middle: 'small', square: 'tall', large: 'tall' }[size]}]`)).waitFor()
      await button('Mute').waitFor()
      await button('Leave').waitFor({ state: size === 'small' ? 'detached' : 'visible' })
      if (w === 4 && h === 2) await page.waitForFunction(() => document.querySelector('section.page:not([inert]) .voice')!.clientWidth > 500)
      await looksRight(ipad, [name], `voice-${size}`)
      await page.evaluate(() => delete document.documentElement.dataset.theme)
    }
    await look('editor', pc)
    for (const [side, n] of [['Width', 6], ['Height', 1]] as const) {
      await pc.locator('.panel').getByLabel(side).fill(String(n))
      await pc.locator('.panel').getByLabel(side).press('Enter')
    }
    await strip.and(page.locator('[data-look=strip]')).waitFor()
  })

  await step('Discord closes and opens again, and rustydeck too, without another question', async () => {
    const { questions } = discord
    await discord.close(true)
    await says('Discord is closed')
    await look('closed')
    await discord.open()
    await says('Evening squad')
    await stop()
    await start()
    await page.locator('.app:not(.away)').waitFor({ timeout: 15_000 })
    await says('Evening squad')
    assert.equal(discord.questions, questions)
  })

  await step('the next key comes before the old one ends', async () => {
    const { questions } = discord
    discord.lasts = 3600
    // As if the PC had been off for 10 days
    discord.keys.clear()
    await discord.close()
    await says('Discord is closed')
    const before = discord.given
    await discord.open()
    await says('Evening squad')
    // That one works for an hour only, so there is another at once, over the same connection
    await until(() => discord.given >= before + 2, 'there is another key')
    await page.waitForTimeout(300)
    discord.lasts = 604_800
    const short = discord.given
    await stop()
    await start()
    await until(() => discord.given === short + 1, 'there is another key')
    await page.locator('.app:not(.away)').waitFor({ timeout: 15_000 })
    await says('Evening squad')
    assert.equal(discord.questions, questions)
  })

  await step('when Discord ends it, the owner is told, and can connect it again', async () => {
    discord.keys.clear()
    discord.refuses = 'invalid_grant'
    await discord.close()
    await discord.open()
    await says('Connect it on the PC, in the settings')
    await side(pc).getByRole('button', { name: 'Settings' }).click()
    await settings.getByRole('alert').getByText('Discord has ended the connection').waitFor()
    discord.refuses = null
    // And programs may not hear about the shared screen any more: everything else still works
    discord.screens = false
    assert.equal(await settings.getByLabel('Application ID').inputValue(), APPLICATION)
    await settings.getByRole('button', { name: 'Connect Discord' }).click()
    await until(() => discord.asking, 'Discord asks')
    discord.say(true)
    await settings.getByText('Connected.', { exact: true }).waitFor()
    await says('Evening squad')
    await tap(button('Mute'))
    await until(() => discord.mute, 'muted')
  })

  await step('no key and no name is written down where it could be read', async () => {
    const file = readFileSync(join(folder, 'discord.json'), 'utf8')
    const log = readFileSync(join(folder, 'rustydeck.log'), 'utf8')
    for (const text of [file, log, readFileSync(join(folder, 'deck.json'), 'utf8')]) assert.doesNotMatch(text, /secret|Mira|Tobi|Juno/i)
    assert.doesNotMatch(log, /squad|Raccoon|\d{15}/)
  })

  await step('disconnecting makes the key void, and the tile says so', async () => {
    await settings.getByRole('button', { name: 'Disconnect Discord' }).click()
    await settings.getByRole('button', { name: 'Connect Discord' }).waitFor()
    await says('Connect it on the PC, in the settings')
    await until(() => discord.keys.size === 0, 'the key is void')
    const saved = JSON.parse(readFileSync(join(folder, 'discord.json'), 'utf8'))
    assert.deepEqual([saved.keys, saved.last], [null, null])
  })
  assert.deepEqual(errors, [])
} catch (e) {
  for (const [n, context] of browser.contexts().entries()) for (const p of context.pages()) await p.screenshot({ path: `${pictures}/voice-failed-${n}.png` }).catch(() => {})
  throw e
} finally {
  await browser.close()
  await stop()
  await discord.stop()
}
console.log('all good')
