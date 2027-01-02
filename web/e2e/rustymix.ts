// A pretend rustymix: its pipe, with the questions and answers of `src/link.rs` there.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { createServer, type Socket } from 'node:net'
import { join } from 'node:path'
import { folder, pretend } from './program.ts'

const session = () => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${process.pid}).SessionId`]).toString().trim()
const PIPE = pretend ? join(folder, 'pretend-rustymix') : String.raw`\\.\pipe\rustymix-${session()}`
const GROUPS = ['game', 'chat', 'media', 'aux']
const TICK = 50

const app = (key: string, name: string, group: string, playing = true, icon = true) => ({ key, name, group, playing, icon })

class Rustymix {
  // ---- how it behaves
  /** The version of the connection */
  link = 1
  /** The switch in its settings */
  lets = true

  // ---- what goes on in it
  mixer = {
    groups: [0.8, 0.6, 0.4, 1].map((volume) => ({ volume, muted: false })),
    mic: { volume: 0.7, muted: false },
    master: { volume: 1, muted: false },
    balance: 0,
    wheel: false,
    headset: null as { level: number | null; charging: boolean } | null,
  }
  apps = [
    app('secret-game.exe', 'Secret Game', 'Game'), app('secret-launcher.exe', 'Secret Launcher', 'Game', false, false),
    app('secret-chat.exe', 'Secret Chat', 'Chat'), app('secret-music.exe', 'Secret Music', 'Media'),
  ]
  levels = [0.5, 0.3, 0.2, 0, 0.35, 0.5]
  /** Everything that was asked, oldest first */
  asked: any[] = []
  watch = { levels: false, apps: false }

  private socket: Socket | null = null
  private told: Record<string, string> = {}
  private server = createServer()

  open() {
    this.server = createServer((s) => this.talk(s))
    return new Promise<void>((done, failed) => this.server.once('error', failed).listen(PIPE, done))
  }
  async close() {
    const closed = new Promise((done) => this.server.close(done))
    this.socket?.destroy()
    await closed
    if (pretend) rmSync(PIPE, { force: true })
  }
  wishes(type: string) {
    return this.asked.filter((a) => a.type === type)
  }

  private say(what: object) {
    this.socket?.write(`${JSON.stringify(what)}\n`)
  }
  /** Only what is news, as the real one */
  private news() {
    const say = (type: string, is: unknown) => {
      if (this.told[type] === JSON.stringify(is)) return
      this.told[type] = JSON.stringify(is)
      this.say({ type, is })
    }
    say('mixer', this.lets ? this.mixer : null)
    if (!this.lets) this.told = { mixer: this.told.mixer! }
    if (this.lets && this.watch.levels) say('levels', this.levels)
    if (this.lets && this.watch.apps) say('apps', this.apps)
  }

  private talk(socket: Socket) {
    this.socket = socket
    this.told = {}
    this.watch = { levels: false, apps: false }
    socket.on('error', () => {})
    this.say({ type: 'hello', version: '0.7.0', link: this.link })
    const timer = setInterval(() => this.news(), TICK)
    socket.on('close', () => clearInterval(timer))
    let got = ''
    socket.on('data', (data) => {
      got += data
      for (let end; (end = got.indexOf('\n')) >= 0; got = got.slice(end + 1)) this.hear(JSON.parse(got.slice(0, end)))
    })
  }

  private hear(question: any) {
    this.asked.push(question)
    const { type, n } = question
    if (type === 'watch') {
      this.watch = { levels: question.levels, apps: question.apps }
      this.told = { mixer: this.told.mixer! }
      return
    }
    if (type === 'icon') {
      // Red: these are blue, green, red and alpha
      const pixels = Buffer.alloc(56 * 56 * 4, Buffer.from([0, 0, 255, 255]))
      return this.say({ type: 'icon', app: question.app, side: 56, bgra: pixels.toString('base64') })
    }
    this.say({ type: 'done', n, ...this.does(question) })
  }

  private does(question: any): { ok: boolean; reason: string | null } {
    const no = (reason: string) => ({ ok: false, reason })
    if (!this.lets) return no('off')
    switch (question.type) {
      case 'set': {
        const { channel, volume, muted } = question
        const fader = channel === 'mic' || channel === 'master' ? this.mixer[channel as 'mic'] : this.mixer.groups[GROUPS.indexOf(channel)]
        assert.ok(fader, channel)
        if (volume !== undefined) fader.volume = volume
        if (muted !== undefined) fader.muted = muted
        break
      }
      case 'balance':
        if (this.mixer.wheel) return no('wheel')
        this.mixer.balance = question.position
        break
      case 'move': {
        const found = this.apps.find((a) => a.key === question.app)
        if (!found) return no('gone')
        found.group = question.to[0].toUpperCase() + question.to.slice(1)
        break
      }
      default:
        assert.fail(`rustymix doesn't know ${question.type}`)
    }
    return { ok: true, reason: null }
  }
}

export const rustymix = new Rustymix()
export const another = app
