// The mixer of rustymix: a page with everything, and tiles with one volume. rustymix itself is a pretend one.
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Ipad, looksRight, pair, side, sideways, talk } from './ipad.ts'
import { folder, openBrowser, pictures, pretend, start, step, stop } from './program.ts'
import { another, rustymix } from './rustymix.ts'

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
const { mixer } = rustymix

try {
  const desk = await Ipad.open(await open(false), 'Start')
  const pc = desk.page
  // Everything that the window on the PC hears
  const heard: string[] = []
  pc.on('websocket', (socket) => socket.on('framereceived', ({ payload }) => heard.push(String(payload))))
  const ipad = await Ipad.open(await open(), 'Start')
  const { page } = ipad
  await pair(pc, page)
  const key = new URL(page.url()).hash.slice(5)
  const shown = page.locator('section.page:not([inert])')
  const fader = (name: string) => shown.getByRole('slider', { name, exact: true })
  const says = (text: string) => page.getByText(text, { exact: true }).first().waitFor()
  const is = (name: string, value: string) => shown.locator(`[role=slider][aria-label="${name}"][aria-valuenow="${value}"]`).waitFor()
  const column = (name: string) => shown.locator(`.column[aria-label="${name}"]`)
  const look = async (name: string, on = page) => {
    await ipad.settled()
    await on.screenshot({ path: `${pictures}/mixer-${name}.png` })
  }
  const addPage = async (name: RegExp) => {
    await side(pc).getByRole('button', { name: 'Add a page' }).click()
    await pc.getByRole('dialog').getByRole('button', { name }).click()
  }

  await step('the mixer is a page to add, and says what helps while rustymix is closed', async () => {
    await addPage(/^Mixer/)
    await pc.getByText('The mixer fills this page.').waitFor()
    await ipad.button('Mixer').click()
    await says('rustymix is closed')
    // rustydeck doesn't know yet where it is
    await says('Open it on the PC. From then on, you can also start it here.')
    await look('closed-first')
    const saved = JSON.parse(readFileSync(join(folder, 'deck.json'), 'utf8')).pages.find((p: any) => p.name === 'Mixer')
    assert.deepEqual([saved.mixer, saved.tiles], [true, []])
  })

  if (pretend) writeFileSync(join(folder, 'rustymix.exe'), `#!/bin/sh\necho "$@" > "${folder}/started"\n`, { mode: 0o755 })

  await step('it appears by itself when rustymix opens, with its apps and their icons', async () => {
    await rustymix.open()
    await is('Game', '80')
    await is('Mic', '70')
    await column('Game').getByText('Secret Game').waitFor()
    await column('Game').getByText('Secret Launcher').waitFor()
    await column('Aux').getByText('No apps').waitFor()
    await column('Chat').locator('.app-chip img').waitFor()
    assert.equal(await column('Mic').locator('.app-chip, p').count(), 0)
    // Red, and not blue
    const colour = await column('Chat').locator('.app-chip img').evaluate((img: HTMLImageElement) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!
      canvas.drawImage(img, 0, 0)
      return [...canvas.getImageData(0, 0, 1, 1).data]
    })
    assert.deepEqual(colour, [255, 0, 0, 255])
    await look('open')
    await look('editor', pc)
  })

  await step('two faders move at once, rustymix gets the last place, and they stay there', async () => {
    const [before, since] = [rustymix.asked.length, Date.now()]
    await ipad.drag([await ipad.middle(fader('Game')), await ipad.middle(fader('Mic'))], 0, 120, { steps: 30 })
    const now = await Promise.all([fader('Game'), fader('Mic')].map(ipad.value))
    assert.ok(now[0]! < 60 && now[1]! < 50, String(now))
    await until(() => Math.round(mixer.groups[0]!.volume * 100) === now[0] && Math.round(mixer.mic.volume * 100) === now[1], 'rustymix has them')
    // Each fader tells it 25 times in a second, and not for every tiny movement
    const [sent, most] = [rustymix.asked.length - before, (2 * (Date.now() - since)) / 40 + 2]
    assert.ok(sent > 4 && sent <= most, `${sent} changes, and not at most ${most}`)
    await page.waitForTimeout(900)
    assert.deepEqual(await Promise.all([fader('Game'), fader('Mic')].map(ipad.value)), now)
  })

  await step('what changes in rustymix shows on the iPad', async () => {
    mixer.groups[1] = { volume: 0.25, muted: true }
    mixer.master.volume = 0.5
    await is('Chat', '25')
    await is('Master', '50')
    await column('Chat').getByText('Off', { exact: true }).waitFor()
    await column('Chat').getByRole('button', { name: 'Mute Chat', pressed: true }).tap()
    await until(() => !mixer.groups[1]!.muted, 'Chat is heard again')
    await shown.getByRole('button', { name: 'Mute everything' }).tap()
    await until(() => mixer.master.muted, 'everything is silent')
    await shown.getByRole('button', { name: 'Mute everything' }).tap()
    await until(() => !mixer.master.muted, 'everything is heard')
  })

  await step('Master and the ChatMix go sideways, and the ChatMix stops in the middle', async () => {
    const line = async (name: string) => ipad.box(fader(name).locator('[data-track]'))
    const at = await ipad.middle(fader('ChatMix'))
    const { width } = await line('ChatMix')
    await ipad.drag([at], width / 4, 0, { steps: 20 })
    await until(() => mixer.balance > 0.3 && mixer.balance < 0.6, `it is more Chat, not ${mixer.balance}`)
    await ipad.drag([at], -width * (mixer.balance / 2) - 10, 0, { steps: 40 })
    await until(() => mixer.balance === 0, `it is in the middle, not ${mixer.balance}`)
    await ipad.drag([await ipad.middle(fader('Master'))], 80, 0)
    await until(() => mixer.master.volume > 0.55, 'Master is louder')
    assert.equal(await ipad.shown(), 'Mixer', 'the page stays')
  })

  await step('an app goes to another category, but never to the microphone', async () => {
    const chip = column('Game').getByRole('group', { name: 'Secret Launcher' })
    const way = async (to: string) => (await ipad.middle(column(to))).x - (await ipad.middle(chip)).x
    await ipad.drag([await ipad.middle(chip)], await way('Mic'), -40, { steps: 20 })
    await page.waitForTimeout(200)
    assert.equal(rustymix.wishes('move').length, 0)
    const moved = ipad.drag([await ipad.middle(chip)], await way('Aux'), -60, { steps: 50 })
    await shown.locator('.column.target').waitFor()
    await shown.locator('.app-chip.carried').waitFor()
    await page.waitForTimeout(450)
    await page.screenshot({ path: `${pictures}/mixer-moving.png` })
    await moved
    await column('Aux').getByText('Secret Launcher').waitFor()
    assert.equal(await shown.locator('.carried').count(), 0)
    await until(() => rustymix.wishes('move').length === 1, 'rustymix hears it')
    const [{ app, to }] = rustymix.wishes('move')
    assert.deepEqual([app, to], ['secret-launcher.exe', 'aux'])
    await page.waitForTimeout(900)
    await column('Aux').getByText('Secret Launcher').waitFor()
  })

  await step('a long list scrolls, and nothing moves with it', async () => {
    for (let n = 1; n <= 6; n++) rustymix.apps.push(another(`secret-${n}.exe`, `Secret Tool ${n}`, 'Media', false))
    const list = column('Media').locator('.apps')
    await list.getByText('Secret Tool 6').waitFor({ state: 'attached' })
    await look('many')
    const asked = rustymix.wishes('move').length
    await ipad.drag([await ipad.middle(list.getByText('Secret Tool 2'))], 4, -90, { steps: 15 })
    await ipad.settled()
    assert.ok(await list.evaluate((l) => l.scrollTop) > 30, 'it has scrolled')
    assert.equal(rustymix.wishes('move').length, asked)
    rustymix.apps.splice(4)
    await list.getByText('Secret Tool 6').waitFor({ state: 'detached' })
  })

  await step('while the wheel on the headset sets the ChatMix, the iPad only shows it', async () => {
    Object.assign(mixer, { wheel: true, balance: -0.5, headset: { level: 75, charging: false } })
    const wheel = shown.getByRole('button', { name: 'ChatMix, set with the wheel on the headset' })
    await wheel.waitFor()
    await shown.getByText('75%').waitFor()
    await look('wheel')
    const before = rustymix.wishes('balance').length
    await ipad.drag([await ipad.middle(wheel)], 60, 0)
    assert.equal(await ipad.shown(), 'Mixer')
    await wheel.tap()
    await page.getByText('The wheel on your headset sets this.').waitFor()
    assert.equal(rustymix.wishes('balance').length, before)
    mixer.headset = { level: null, charging: false }
    await shown.locator('.headset').getByText('Off').waitFor()
    mixer.headset = { level: 50, charging: true }
    await shown.locator('.headset').getByText('50%').waitFor()
  })

  await step('a tile with one volume: chosen on the PC, dragged and tapped on the iPad', async () => {
    await addPage(/^Empty/)
    for (const name of ['Game', 'Mic']) {
      await side(pc).getByRole('button', { name: 'Mixer volume' }).click()
      await pc.locator('.panel').getByRole('button', { name, exact: true }).click()
    }
    await ipad.button('New page').click()
    await ipad.settled()
    assert.equal(await shown.getByRole('slider').count(), 2)
    await is('Mic', String(Math.round(mixer.mic.volume * 100)))
    await until(() => rustymix.watch.levels && !rustymix.watch.apps, 'rustymix knows that no apps show')
    const { volume } = mixer.mic
    await ipad.drag([await ipad.middle(fader('Mic'))], 0, -60)
    await until(() => mixer.mic.volume > volume + 0.1, 'the microphone is louder')
    await ipad.press(await ipad.middle(fader('Mic')))
    await until(() => mixer.mic.muted, 'the microphone is off')
    await shown.getByText('Off', { exact: true }).waitFor()
    await look('tiles')
    await look('tiles-editor', pc)
    await ipad.press(await ipad.middle(fader('Mic')))
    await until(() => !mixer.mic.muted, 'the microphone is on')
    await looksRight(ipad, ['Mixer', 'New page'], 'mixer')
    await page.evaluate(() => delete document.documentElement.dataset.theme)
  })

  await step('rustymix tells nothing that nobody looks at', async () => {
    await ipad.button('Start').click()
    // The window on the PC still shows the tiles
    await side(pc).getByRole('button', { name: 'Start', exact: true }).click()
    await until(() => !rustymix.watch.levels && !rustymix.watch.apps, 'rustymix may rest')
    await ipad.button('Mixer').click()
    await until(() => rustymix.watch.levels && rustymix.watch.apps, 'and begins again')
    await column('Chat').getByText('Secret Chat').waitFor()
  })

  if (pretend) {
    await step('while the PC is locked, the volumes work, but no app moves', async () => {
      const lock = join(folder, 'pretend-locked')
      writeFileSync(lock, '')
      const moves = rustymix.wishes('move').length
      await column('Game').getByRole('button', { name: 'Mute Game' }).tap()
      await until(() => mixer.groups[0]!.muted, 'Game is silent')
      const chip = column('Chat').getByRole('group', { name: 'Secret Chat' })
      await ipad.drag([await ipad.middle(chip)], 260, 0, { steps: 20 })
      await says('The PC is locked.')
      await column('Chat').getByText('Secret Chat').waitFor()
      assert.equal(rustymix.wishes('move').length, moves)
      rmSync(lock)
    })
  }

  await step('only a paired iPad hears which apps are open, and only their pictures', async () => {
    const watch = { type: 'watch', gauges: [], media: false, mixer: true, apps: true }
    const { answers } = await talk(page, [{ type: 'hello', key }, watch, { type: 'mix', n: 1, wish: { do: 'quit' } }])
    assert.ok(answers.some((a) => a.type === 'apps' && a.apps.length === 4))
    const stranger = await talk(page, [{ type: 'hello', key: 'wrong' }, watch])
    assert.ok(stranger.closed && !/Secret|levels/.test(JSON.stringify(stranger.answers)))
    const ask = (app: string, more: RequestInit = {}) => page.evaluate(({ app, more }) => fetch(`/api/app/${app}`, more).then((r) => r.status), { app, more })
    const mine = { headers: { authorization: `Bearer ${key}` } }
    assert.equal(await ask('secret-chat.exe'), 401)
    assert.equal(await ask('secret-chat.exe', mine), 200)
    assert.equal(await ask('secret-launcher.exe', mine), 404, 'it has none')
    assert.equal(await ask('notepad.exe', mine), 404)
    // The window on the PC asks for them too, and gets none
    const more = await pc.evaluate((watch) => new Promise<string[]>((done) => {
      const all: string[] = []
      const socket = new WebSocket(`ws://${location.host}/api/pc/live`)
      socket.onmessage = (e) => all.push(e.data)
      socket.onopen = () => {
        socket.send(JSON.stringify({ type: 'hello', key: '' }))
        socket.send(JSON.stringify(watch))
        socket.send(JSON.stringify({ type: 'mix', n: 1, wish: { do: 'mute', channel: 'aux', on: true } }))
      }
      setTimeout(() => done(all), 900)
    }), watch)
    assert.ok(more.some((m) => m.includes('"levels"')) && heard.length > 0)
    assert.ok(![...heard, ...more].some((m) => m.includes('Secret')))
    assert.equal(mixer.groups[3]!.muted, false)
  })

  await step('when rustymix closes, the iPad says so and comes back by itself', async () => {
    await rustymix.close()
    await says('rustymix is closed')
    if (pretend) await says('The mixer comes back by itself when it opens.')
    await look('closed')
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => e.scrollLeft).map((e) => e.className)), [], 'nothing is shifted')
    await ipad.button('New page').click()
    await shown.getByText('rustymix is closed').first().waitFor()
    await look('tiles-closed')
    await ipad.button('Mixer').click()
    await rustymix.open()
    await column('Chat').getByText('Secret Chat').waitFor()
  })

  await step('rustydeck itself may start again, too', async () => {
    await stop()
    await start()
    await page.locator('.app:not(.away)').waitFor({ timeout: 15_000 })
    await column('Chat').getByText('Secret Chat').waitFor()
  })

  await step('the switch in rustymix, and a rustymix from the future', async () => {
    rustymix.lets = false
    await says('rustymix keeps others out')
    await look('off')
    rustymix.lets = true
    await column('Chat').getByText('Secret Chat').waitFor()
    await rustymix.close()
    rustymix.link = 2
    await rustymix.open()
    await says('Your rustydeck is too old')
    await rustymix.close()
    rustymix.link = 1
    await says('rustymix is closed')
  })

  if (pretend) {
    const running = join(folder, 'pretend-programs')
    await step('the iPad starts it, beside the clock, but not while the PC is locked', async () => {
      const lock = join(folder, 'pretend-locked')
      const button = shown.getByRole('button', { name: 'Start rustymix' })
      writeFileSync(lock, '')
      await button.tap()
      await says('The PC is locked.')
      assert.ok(!existsSync(join(folder, 'started')))
      rmSync(lock)
      await button.tap()
      await shown.getByRole('button', { name: 'Starting…' }).waitFor()
      await until(() => existsSync(join(folder, 'started')), 'it was started')
      await until(() => readFileSync(join(folder, 'started'), 'utf8') === '--tray\n', 'without its window')
      await rustymix.open()
      await column('Chat').getByText('Secret Chat').waitFor()
      await rustymix.close()
      await says('rustymix is closed')
    })

    await step('one from before 0.7.0 is open, but never answers', async () => {
      mkdirSync(running)
      writeFileSync(join(running, 'rustymix.exe'), '')
      chmodSync(join(running, 'rustymix.exe'), 0o755)
      await page.getByText('Your rustymix is too old', { exact: true }).first().waitFor({ timeout: 14_000 })
      await look('old')
      rmSync(running, { recursive: true })
      await says('rustymix is closed')
    })
  }

  await step('no app is written down', () => {
    for (const file of ['rustydeck.log', 'deck.json', 'rustymix.json'].map((f) => join(folder, f)).filter(existsSync)) assert.doesNotMatch(readFileSync(file, 'utf8'), /secret/i, file)
    return Promise.resolve()
  })
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await rustymix.close().catch(() => {})
  await stop()
}
console.log('all good')
