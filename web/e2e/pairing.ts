// Setting up, pairing, and everyone who must be refused.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { get } from 'node:https'
import { get as plainGet } from 'node:http'
import { networkInterfaces } from 'node:os'
import { join } from 'node:path'
import { makeCode, pair, sideways, talk } from './ipad.ts'
import { deck, done, folder, home, openBrowser, pictures, port, start, step, stop } from './program.ts'

// The way an iPad reaches the PC, and not the PC itself
const number = Object.values(networkInterfaces()).flat().find((a) => a?.family === 'IPv4' && !a.internal)?.address
if (!number) throw new Error('this test needs a network address')
const network = `http://${number}:${port}`

const status = (secure: boolean, path: string, headers: Record<string, string>, method = 'GET') =>
  new Promise<number>((ready, fail) => {
    const options = { host: '127.0.0.1', port: secure ? port + 1 : port, path, headers, method, rejectUnauthorized: false }
    const answered = (r: import('node:http').IncomingMessage) => (r.resume(), ready(r.statusCode!))
    ;(secure ? get(options, answered) : plainGet(options, answered)).on('error', fail)
  })

await start()
// On Linux, nothing answers for the PC's .local name
const browser = await openBrowser(...(process.platform === 'win32' ? [] : ['--host-resolver-rules=MAP *.local 127.0.0.1']))
const errors: string[] = []
async function open(trusts = true) {
  const context = await browser.newContext({ viewport: sideways, hasTouch: true, ignoreHTTPSErrors: trusts })
  context.setDefaultTimeout(8000)
  context.on('weberror', (e) => errors.push(String(e.error())))
  context.on('console', (m) => m.type() === 'error' && !/ERR_CERT|WebSocket|ERR_CONNECTION|403/.test(m.text()) && errors.push(m.text()))
  return context.newPage()
}

try {
  const pc = await (await browser.newContext({ viewport: { width: 1100, height: 900 } })).newPage()
  const ipad = await open()
  const needsCode = (page = ipad) => page.getByRole('heading', { name: 'Pair with your PC' }).waitFor()

  await step('other websites and names are refused, on both ports', async () => {
    const upgrade = { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' }
    for (const secure of [false, true]) {
      const host = `localhost:${secure ? port + 1 : port}`
      assert.equal(await status(secure, '/', { host }), 200)
      assert.equal(await status(secure, '/', { host: 'evil.example' }), 403)
      assert.equal(await status(secure, '/', { host, origin: 'https://evil.example' }), 403)
      assert.equal(await status(secure, '/live', { host, ...upgrade }), 403, 'it has to say where it comes from')
      assert.equal(await status(secure, '/live', { host, ...upgrade, origin: 'https://evil.example' }), 403)
    }
    const own = `localhost:${port + 1}`
    assert.equal(await status(true, '/api/pair', { host: own }, 'POST'), 403)
    assert.equal(await status(false, '/api/pc/code', { host: `localhost:${port}` }, 'POST'), 403)
  })

  await step('plain http has nothing but the setup page, and the PC page only on the PC', async () => {
    for (const path of ['/pc', '/api/pc', '/editor', '/api/pc/live']) assert.equal((await fetch(network + path)).status, 403)
    for (const path of ['code', 'remove', 'wallpaper']) {
      const reply = await fetch(`${network}/api/pc/${path}`, { method: 'POST', headers: { origin: network, 'content-type': 'application/json' }, body: '{}' })
      assert.equal(reply.status, 403, path)
    }
    for (const path of ['/live', '/example', '/index.html', '/pc.html', '/test']) assert.equal((await fetch(network + path)).status, 404, path)
    assert.equal((await fetch(`${network}/api/pair`, { method: 'POST', headers: { origin: network }, body: '{}' })).status, 404)
    const own = { host: `localhost:${port + 1}` }
    for (const path of ['/pc', '/api/pc', '/pc.html', '/setup.html', '/editor', '/api/pc/live', '/api/edit/programs', '/api/edit/import']) assert.equal(await status(true, path, own), 404, path)
    // Where the editor was before
    const moved = await fetch(`${home}/editor`, { redirect: 'manual' })
    assert.equal(moved.headers.get('location'), '/pc')
  })

  await step('the setup page gives the certificate, and notices when the iPad trusts it', async () => {
    const stranger = await open(false)
    await stranger.goto(network)
    await stranger.getByRole('link', { name: 'Download the certificate' }).waitFor()
    await stranger.waitForTimeout(500)
    assert.equal(await stranger.getByText('The certificate works').count(), 0)
    await stranger.screenshot({ path: `${pictures}/setup.png`, fullPage: true })
    const certificate = await fetch(`${network}/rustydeck.cer`)
    assert.equal(certificate.headers.get('content-type'), 'application/x-x509-ca-cert')

    await ipad.goto(network)
    await ipad.getByText('The certificate works').waitFor()
    await ipad.screenshot({ path: `${pictures}/setup-done.png` })
    await ipad.getByRole('link', { name: 'Continue' }).click()
    await needsCode()
    assert.match(ipad.url(), /^https:\/\/[a-z0-9-]+\.local:/)
  })

  await step('without a code, nobody gets in', async () => {
    await ipad.goto(`${deck}/`)
    await needsCode()
    await ipad.getByLabel('Code from the PC').fill('123456')
    await ipad.getByText('There is no code to use right now').waitFor()
    for (const first of [{ type: 'run', n: 1, action: 'copy', confirmed: true }, { type: 'hello', key: '' }, { type: 'hello', key: 'x'.repeat(64) }, { type: 'save', pages: [], wallpaper: { ready: 'hills' }, theme: 'system', hold: 3, limits: { cpu: [75, 90], gpu: [75, 85] }, actions: {} }]) {
      const { answers, closed } = await talk(ipad, [first, { type: 'run', n: 2, action: 'copy', confirmed: true }])
      assert.ok(closed)
      assert.ok(answers.every((a) => a.type === 'unpaired'), JSON.stringify(answers))
    }
    assert.deepEqual(done(), [])
  })

  await step('a code locks after five wrong tries', async () => {
    const code = await makeCode(pc)
    const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0')
    await pc.screenshot({ path: `${pictures}/pc-adding.png`, fullPage: true })
    for (const left of ['4 tries left', '3 tries left', '2 tries left', '1 try left', 'Too many wrong tries']) {
      await ipad.getByLabel('Code from the PC').fill(wrong)
      await ipad.getByText(left).waitFor()
    }
    await ipad.screenshot({ path: `${pictures}/pair.png` })
    await ipad.getByLabel('Code from the PC').fill(code)
    await ipad.getByText('Too many wrong tries').waitFor()
    await pc.getByText('wrong code too many times').waitFor()
    await pc.getByRole('button', { name: 'Cancel' }).click()
  })

  await step('the right code pairs, and the key is in the address for the Home Screen', async () => {
    await pair(pc, ipad)
    assert.match(new URL(ipad.url()).hash, /^#key=[0-9a-f]{64}$/)
    await pc.locator('.device', { hasText: 'Connected' }).waitFor()
    const saved = readFileSync(join(folder, 'devices.json'), 'utf8')
    assert.ok(!saved.includes(new URL(ipad.url()).hash.slice(5)), 'the PC keeps only a hash')
  })
  const address = ipad.url()
  const section = (page = ipad) => page.locator('section[aria-label=Start]')

  await step('the Home Screen starts with an empty storage, and still gets in', async () => {
    const homeScreen = await open()
    await homeScreen.goto(address)
    await section(homeScreen).waitFor()
    await homeScreen.context().close()
  })

  await step('a scanned code pairs by itself', async () => {
    await makeCode(pc)
    const link = (await (await fetch(`${home}/api/pc`)).json()).pair.url as string
    const second = await open()
    await second.goto(link.replace(/^https:\/\/[^/]+/, deck))
    await section(second).waitFor()
    await pc.getByRole('button', { name: 'Done' }).click()
    assert.equal(await pc.locator('.device').count(), 2)
    await second.context().close()
  })

  await step('another phone or browser is refused, though an iPad is paired', async () => {
    const phone = await open()
    await phone.goto(`${deck}/`)
    await needsCode(phone)
    await phone.goto(`${deck}/#key=${'0'.repeat(64)}`)
    await phone.reload()
    await needsCode(phone)
    assert.equal(await section(phone).count(), 0)
    await phone.context().close()
  })

  await step('the pairing is still there after the program restarts', async () => {
    await stop()
    await ipad.getByText('Looking for your PC').waitFor()
    await ipad.screenshot({ path: `${pictures}/away.png` })
    await pc.getByText("rustydeck isn't running").waitFor()
    await start()
    await ipad.getByText('Looking for your PC').waitFor({ state: 'detached', timeout: 10_000 })
    // Only this iPad came back
    await pc.locator('.device', { hasText: 'Connected' }).nth(1).waitFor({ state: 'detached' })
    await pc.locator('.device', { hasText: 'Connected' }).waitFor()
  })

  await step('a removed iPad is out at once, and can pair again with its old Home Screen icon', async () => {
    const mine = pc.locator('.device', { hasText: 'Connected' })
    await mine.getByRole('button', { name: 'Remove' }).click()
    await pc.screenshot({ path: `${pictures}/pc.png`, fullPage: true })
    await pc.getByRole('button', { name: /^Remove ./ }).click()
    await needsCode()
    const key = new URL(address).hash.slice(5)
    assert.deepEqual((await talk(ipad, [{ type: 'hello', key }])).answers, [{ type: 'unpaired' }])
    await ipad.reload()
    await needsCode()

    const code = await makeCode(pc)
    await ipad.getByLabel('Code from the PC').fill(code)
    await section().waitFor()
    await pc.getByRole('button', { name: 'Done' }).click()
    assert.notEqual(ipad.url(), address)
    // The icon still has the old address
    await ipad.goto('about:blank')
    await ipad.goto(address)
    await section().waitFor()
  })

  await step('the log holds no code and no key', async () => {
    const log = readFileSync(join(folder, 'rustydeck.log'), 'utf8')
    assert.match(log, /paired a new device/)
    assert.doesNotMatch(log, /[0-9a-f]{32}|\b\d{6}\b/)
    if (process.platform === 'win32') assert.match(log, /the tray icon is there/)
  })
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await stop()
}
console.log('all good')
