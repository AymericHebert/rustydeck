// Starts and stops the real program, with its own settings folder. Needs a built program:
//   RUSTYDECK_EXE=../target/debug/rustydeck npm run e2e
// BROWSER_CHANNEL=msedge picks Edge, which can play H.264. Playwright's own Chromium may not.
import { type ChildProcess, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const exe = process.env.RUSTYDECK_EXE ?? '../target/debug/rustydeck'
export const port = Number(process.env.TEST_PORT ?? 47900)
export const home = `http://localhost:${port}`
export const pictures = 'test-results'
mkdirSync(pictures, { recursive: true })
export const folder = mkdtempSync(join(tmpdir(), 'rustydeck-'))
const env = { ...process.env, RUSTYDECK_PORT: String(port), RUSTYDECK_DIR: folder }

let program: ChildProcess
export async function start() {
  program = spawn(exe, ['--quiet'], { env, stdio: 'inherit' })
  for (let i = 0; i < 100; i++) {
    if (await fetch(home).then((r) => r.ok, () => false)) return
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('rustydeck did not answer')
}
export const stop = () => new Promise((done) => { program.once('exit', done); program.kill() })

export const openBrowser = () =>
  chromium.launch({ channel: process.env.BROWSER_CHANNEL, executablePath: process.env.BROWSER_PATH, args: ['--no-proxy-server'] })

export async function step(name: string, run: () => Promise<unknown>) {
  await run()
  console.log(`ok  ${name}`)
}
