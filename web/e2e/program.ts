// Starts and stops the real program, with its own settings folder. Needs a built program:
//   RUSTYDECK_EXE=../target/debug/rustydeck npm run e2e
// BROWSER_CHANNEL=msedge picks Edge. TEST_PORT lets two tests run at the same time.
import { type ChildProcess, spawn } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'

const exe = process.env.RUSTYDECK_EXE ?? '../target/debug/rustydeck'
export const port = Number(process.env.TEST_PORT ?? 47900)
/** Plain http, where only the PC page and the certificate are */
export const home = `http://localhost:${port}`
/** https, for the iPad */
export const deck = `https://localhost:${port + 1}`
export const pictures = 'test-results'
mkdirSync(pictures, { recursive: true })
export const folder = mkdtempSync(join(tmpdir(), 'rustydeck-'))
export const env: NodeJS.ProcessEnv = { ...process.env, RUSTYDECK_PORT: String(port), RUSTYDECK_DIR: folder }

let program: ChildProcess
export async function start() {
  program = spawn(exe, ['--quiet'], { env, stdio: 'inherit' })
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${home}/api/setup`).then((r) => r.ok, () => false)) return
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('rustydeck did not answer')
}
export const stop = () => new Promise((done) => { program.once('exit', done); program.kill() })

export const openBrowser = (...args: string[]) =>
  chromium.launch({ channel: process.env.BROWSER_CHANNEL, executablePath: process.env.BROWSER_PATH, args: ['--no-proxy-server', ...args] })

export async function step(name: string, run: () => Promise<unknown>) {
  await run()
  console.log(`ok  ${name}`)
}

/** What the pretend PC was told to do, when this doesn't run on Windows. */
export const pretend = process.platform !== 'win32'
export const done = () => {
  const log = join(folder, 'pretend.log')
  return existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []
}

/** An Argus with one tool. It answers as the real one might. */
export function pretendArgus(degrees: number) {
  mkdirSync(join(folder, 'pretend-programs'))
  const argus = join(folder, 'pretend-programs', 'Argus.exe')
  writeFileSync(argus, `#!${process.execPath}
    require('node:readline').createInterface({ input: process.stdin }).on('line', (line) => {
      const { id, method } = JSON.parse(line)
      const result = { initialize: {}, 'tools/list': { tools: [{ name: 'end_process' }, { name: 'system_overview' }] }, 'tools/call': { structuredContent: { cpu: { usage: 9, temperature_c: ${degrees} } } } }[method]
      if (result) console.log(JSON.stringify({ jsonrpc: '2.0', id, result }))
    })`)
  chmodSync(argus, 0o755)
}
