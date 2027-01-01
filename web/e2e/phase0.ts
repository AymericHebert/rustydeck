// Uses the real program in a real browser. Needs a built program:
//   RUSTYDECK_EXE=../target/debug/rustydeck npm run e2e
// BROWSER_CHANNEL=msedge picks Edge, which can play H.264. Playwright's own Chromium may not.
import assert from 'node:assert/strict'
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { get, request } from 'node:http'
import { hostname, networkInterfaces, tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright-core'

const exe = process.env.RUSTYDECK_EXE ?? '../target/debug/rustydeck'
const port = 47900
const home = `http://localhost:${port}`
// Browsers treat localhost as secure even without https. The iPad gets a number, so use one here too.
const number = Object.values(networkInterfaces()).flat().find((a) => a?.family === 'IPv4' && !a.internal)?.address
if (!number) throw new Error('this test needs a network address')
const network = `http://${number}:${port}`
const pictures = 'test-results'
mkdirSync(pictures, { recursive: true })
const folder = mkdtempSync(join(tmpdir(), 'rustydeck-'))
const env = { ...process.env, RUSTYDECK_PORT: String(port), RUSTYDECK_DIR: folder }

let program: ChildProcess
async function start() {
  program = spawn(exe, ['--quiet'], { env, stdio: 'inherit' })
  for (let i = 0; i < 100; i++) {
    if (await fetch(home).then((r) => r.ok, () => false)) return
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('rustydeck did not answer')
}
const stop = () => new Promise((done) => { program.once('exit', done); program.kill() })

const status = (path: string, headers: Record<string, string>) =>
  new Promise<number>((done, fail) => get({ host: '127.0.0.1', port, path, headers }, (r) => { r.resume(); done(r.statusCode!) }).on('error', fail))

/** Sends a video offer to one exact address of this PC, as the iPad does when it picks an IPv6 address for the PC's name. */
const offerVideo = (address: string, offer: string) =>
  new Promise<string>((done, fail) => {
    const headers = { host: `localhost:${port}`, origin: home }
    const sent = request({ host: address, port, path: '/api/video', method: 'POST', headers }, (r) => {
      let text = ''
      r.on('data', (part) => (text += part)).on('end', () => done(text))
    })
    sent.on('error', fail).end(offer)
  })

async function step(name: string, run: () => Promise<unknown>) {
  await run()
  console.log(`ok  ${name}`)
}
const connected = (page: Page) => page.getByText('Connected to your PC').waitFor({ timeout: 15_000 })
const check = (page: Page, name: string) => page.locator('li', { hasText: name }).locator('.mark').textContent()

await start()
const browser = await chromium.launch({
  channel: process.env.BROWSER_CHANNEL,
  executablePath: process.env.BROWSER_PATH,
  args: ['--no-proxy-server'],
})
try {
  const context = await browser.newContext({ viewport: { width: 1194, height: 834 }, ignoreHTTPSErrors: true })
  const errors: string[] = []
  context.on('weberror', (e) => errors.push(String(e.error())))
  context.on('console', (m) => m.type() === 'error' && !/WebSocket connection|ERR_CONNECTION/.test(m.text()) && errors.push(m.text()))
  const ipad = await context.newPage()
  const pc = await context.newPage()

  await step('other websites and names are refused', async () => {
    const own = `localhost:${port}`
    assert.equal(await status('/', { host: own }), 200)
    assert.equal(await status('/', { host: `evil.example:${port}` }), 403)
    assert.equal(await status('/', { host: own, origin: 'https://evil.example' }), 403)
    const live = { connection: 'Upgrade', upgrade: 'websocket', 'sec-websocket-version': '13', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' }
    assert.equal(await status('/live', { host: own, ...live }), 403)
    assert.equal(await status('/live', { host: own, ...live, origin: 'https://evil.example' }), 403)
    const post = await fetch(`${home}/api/video`, { method: 'POST', body: 'x' })
    assert.equal(post.status, 403)
  })

  await step('the PC page only opens on the PC', async () => {
    assert.equal((await fetch(`${network}/pc`)).status, 403)
    assert.equal((await fetch(`${network}/api/pc`)).status, 403)
  })

  await step('the PC page shows a QR code', async () => {
    await pc.goto(`${home}/pc`)
    await pc.locator('.qr').waitFor()
    assert.ok(await pc.locator('.qr').evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0))
  })

  await step('the iPad page connects and measures the delay', async () => {
    await ipad.goto(`${network}/#key=abc`)
    await connected(ipad)
    await ipad.getByText('round trip · slowest').waitFor()
    assert.equal(await check(ipad, 'Secure connection'), 'No')
    assert.equal(await check(ipad, 'Key is in the address'), 'Yes')
    assert.equal(await check(ipad, 'Key was saved earlier'), 'No')
  })

  await step('the saved key is found again', async () => {
    await ipad.reload()
    await connected(ipad)
    assert.equal(await check(ipad, 'Key was saved earlier'), 'Yes')
  })

  await step('it connects again after the program restarts', async () => {
    await stop()
    await ipad.getByText('Connection lost').waitFor()
    await start()
    await connected(ipad)
    await ipad.getByText('reconnected 1 time').waitFor()
  })

  await step('the PC page shows what the iPad reported', async () => {
    await pc.getByRole('cell', { name: 'Connected' }).waitFor()
    await pc.getByRole('button', { name: 'Copy results' }).isEnabled()
  })

  const h264 = await ipad.evaluate(() => RTCRtpReceiver.getCapabilities('video')?.codecs.some((c) => c.mimeType === 'video/H264'))
  if (h264 || process.env.BROWSER_CHANNEL) {
    await step('the test video plays over WebRTC', async () => {
      await ipad.getByRole('button', { name: 'Start video test' }).click()
      await ipad.locator('[data-video=playing]').waitFor({ timeout: 20_000 })
      await ipad.waitForTimeout(6000)
      const text = await ipad.locator('[data-video=playing]').textContent()
      console.log(`    ${text?.trim()}`)
      const frames = Number(/(\d+) frames/.exec(text ?? '')?.[1])
      assert.ok(frames > 90, `only ${frames} frames`)
      await ipad.screenshot({ path: `${pictures}/ipad.png` })
      await ipad.getByRole('button', { name: 'Stop video' }).click()
      await ipad.locator('[data-video=worked]').waitFor()
    })

    const six = Object.entries(networkInterfaces()).flatMap(([name, all]) =>
      (all ?? []).filter((a) => a.family === 'IPv6' && !a.internal).map((a) => {
        const zone = process.platform === 'win32' ? a.scopeid : name
        return a.scopeid ? `${a.address}%${zone}` : a.address
      }),
    )
    for (const address of six) {
      await step(`the video finds its way over IPv6 (${address.split(':')[0]}::)`, async () => {
        const offer = await ipad.evaluate(async () => {
          const connection = new RTCPeerConnection()
          connection.addTransceiver('video', { direction: 'recvonly' })
          const { sdp } = await connection.createOffer()
          connection.close()
          return sdp!
        })
        // Only two videos may run at once, so give each its own program
        await stop()
        await start()
        assert.match(await offerVideo(address, offer), /^v=0/)
      })
    }
    if (!six.length) console.log('--  SKIPPED: this PC has no IPv6, so video over IPv6 was not tested')

    if (process.platform === 'win32') {
      await step("the video plays through the PC's name", async () => {
        const named = await context.newPage()
        await named.goto(`http://${hostname().toLowerCase()}.local:${port}/`)
        await connected(named)
        await named.getByRole('button', { name: 'Start video test' }).click()
        await named.locator('[data-video=playing]').waitFor({ timeout: 20_000 })
        await named.close()
      })
    }
  } else {
    console.log('--  SKIPPED: this browser has no H.264, so the video test did not run')
  }

  if (process.platform === 'win32') {
    await step('the tray icon is made', async () => {
      assert.match(readFileSync(join(folder, 'rustydeck.log'), 'utf8'), /the tray icon is there/)
    })
  }

  await step('https works and is a secure context', async () => {
    const secure = await context.newPage()
    await secure.goto(`https://localhost:${port + 1}/#key=abc`)
    await connected(secure)
    assert.equal(await check(secure, 'Secure connection'), 'Yes')
    await secure.screenshot({ path: `${pictures}/ipad-https.png` })
    await secure.close()
  })

  await pc.bringToFront()
  await pc.waitForTimeout(1600)
  await pc.screenshot({ path: `${pictures}/pc.png`, fullPage: true })
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  await stop()
}
console.log('all good')
