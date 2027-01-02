// A pretend Discord: its pipe, and the two addresses of its website that rustydeck uses. It behaves as Discord did on the owner's PC,
// and is as strict as its documentation says.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, rmSync } from 'node:fs'
import { createServer as http } from 'node:http'
import { createServer, type Socket } from 'node:net'
import { join } from 'node:path'
import { env, folder, port, pretend } from './program.ts'

export const APPLICATION = '123456789012345678'
export const ME = '111111111111111111'
const SERVER = '999999999999999999'
const BACK = 'http://127.0.0.1/callback'
const PIPE = pretend ? join(folder, 'pretend-discord') : String.raw`\\.\pipe\discord-ipc-0`
const CHANGES = ['VOICE_STATE_CREATE', 'VOICE_STATE_UPDATE', 'VOICE_STATE_DELETE', 'SPEAKING_START', 'SPEAKING_STOP']

export interface Somebody { id: string; name: string; avatar: string | null; volume: number; self_mute: boolean; self_deaf: boolean }
interface Channel { id: string; type: number; name: string; guild_id: string | null; people: Somebody[] }

export const somebody = (n: number, name: string, avatar: string | null = null): Somebody => ({ id: `22222222222222${String(n).padStart(4, '0')}`, name, avatar, volume: 100, self_mute: false, self_deaf: false })
const me = somebody(0, 'Secret Me')
me.id = ME

class Refused extends Error {
  readonly code: number
  constructor(code: number, message: string) {
    super(message)
    this.code = code
  }
}

class Discord {
  // ---- how this Discord behaves
  tester = true
  /** Whether programs may still hear about the shared screen */
  screens = true
  /** How long a new key works, in seconds */
  lasts = 604_800
  /** What it says when it is asked for new keys, instead of giving them */
  refuses: string | null = null

  // ---- what goes on in it
  channels: Channel[] = []
  here: string | null = null
  mute = false
  deaf = false
  /** Everything that was asked, oldest first */
  asked: { cmd: string; evt?: string; args: any }[] = []
  /** How many times the owner was asked */
  questions = 0
  /** Those that work */
  keys = new Set<string>()
  given = 0
  faces: string[] = []

  private code = { code: '', challenge: '' }
  private refresh = ''
  private scopes: string[] = []
  private answer: ((yes: boolean) => void) | null = null
  private heard = new Set<string>()
  private socket: Socket | null = null
  private before: { mute: boolean; deaf: boolean } | null = null
  private server = createServer((s) => this.talk(s))
  private web = http((question, answer) => {
    let text = ''
    question.on('data', (d) => (text += d))
    question.on('end', () => {
      const { status, type, body } = this.website(question.url!, text)
      answer.writeHead(status, { 'content-type': type }).end(body)
    })
  })

  async start() {
    const on = port + 7
    env.RUSTYDECK_PRETEND_DISCORD = String(on)
    await new Promise<void>((done) => this.web.listen(on, '127.0.0.1', done))
  }
  stop() {
    this.web.close()
    return this.close()
  }
  open() {
    this.server = createServer((s) => this.talk(s))
    return new Promise<void>((done, failed) => this.server.once('error', failed).listen(PIPE, done))
  }
  /** With or without saying so */
  async close(goodbye = false) {
    const closed = new Promise((done) => this.server.close(done))
    if (goodbye) this.write(2, { code: 1000, message: 'Goodbye' })
    this.socket?.destroySoon()
    await closed
    if (pretend) rmSync(PIPE, { force: true })
  }
  /** The owner answers the question. */
  say(yes: boolean) {
    assert.ok(this.answer, 'Discord has asked nothing')
    this.answer(yes)
    this.answer = null
  }
  get asking() {
    return this.answer !== null
  }
  channel(id = this.here) {
    return this.channels.find((c) => c.id === id)
  }

  // ---- what happens

  private report(evt: string, data: object) {
    const channel = CHANGES.includes(evt) ? this.here : ''
    if (this.heard.has(`${evt}${channel}`)) this.write(1, { cmd: 'DISPATCH', evt, data, nonce: null })
  }
  state = ({ id, name, avatar, volume, self_mute, self_deaf }: Somebody) => ({
    nick: null, mute: false, volume, pan: { left: 1, right: 1 },
    user: { id, username: name.toLowerCase(), global_name: name, avatar, bot: false },
    voice_state: { mute: false, deaf: false, self_mute, self_deaf, suppress: false },
  })
  go(to: string | null) {
    const people = this.channel()?.people
    if (people) people.splice(0, people.length, ...people.filter((p) => p !== me))
    this.here = to
    this.channel()?.people.push(me)
    this.report('VOICE_CHANNEL_SELECT', { channel_id: to, guild_id: this.channel()?.guild_id ?? null })
  }
  comes(person: Somebody) {
    this.channel()!.people.push(person)
    this.report('VOICE_STATE_CREATE', this.state(person))
  }
  goes(person: Somebody) {
    const { people } = this.channel()!
    people.splice(people.indexOf(person), 1)
    this.report('VOICE_STATE_DELETE', this.state(person))
  }
  changes(person: Somebody) {
    this.report('VOICE_STATE_UPDATE', this.state(person))
  }
  talks({ id }: { id: string }, on: boolean) {
    this.report(on ? 'SPEAKING_START' : 'SPEAKING_STOP', { channel_id: this.here, user_id: id })
  }
  /** As on the owner's PC: a shared screen looks as if it stopped once, and the same call is chosen again. */
  shares(on: boolean) {
    for (const active of on ? [true, false, true] : [false]) this.report('SCREENSHARE_STATE_UPDATE', { active, pid: null, application: null })
    if (on) this.report('VOICE_CHANNEL_SELECT', { channel_id: this.here, guild_id: this.channel()?.guild_id ?? null })
  }
  settings({ mute = this.mute, deaf = this.deaf }) {
    Object.assign(this, { mute, deaf })
    this.report('VOICE_SETTINGS_UPDATE', this.voice)
  }
  private get voice() {
    // While deafened, Discord doesn't call it muted
    return { mute: this.mute && !this.deaf, deaf: this.deaf, mode: { type: 'VOICE_ACTIVITY' } }
  }

  // ---- the pipe

  private write(kind: number, body: object) {
    const text = Buffer.from(JSON.stringify(body))
    const head = Buffer.alloc(8)
    head.writeUInt32LE(kind, 0)
    head.writeUInt32LE(text.length, 4)
    this.socket?.write(Buffer.concat([head, text]))
  }

  private talk(socket: Socket) {
    // Like Discord, it answers one question after the other, and one program after the other here
    this.socket?.destroy()
    this.socket = socket
    this.heard.clear()
    let in_ = false
    let got = Buffer.alloc(0)
    socket.on('error', () => {})
    socket.on('close', () => {
      if (this.socket !== socket) return
      this.socket = null
      this.answer = null
      if (this.before) this.settings(this.before)
      this.before = null
    })
    const ping = setInterval(() => this.socket === socket && this.write(3, { still: 'there' }), 50)
    socket.on('close', () => clearInterval(ping))
    socket.on('data', async (data) => {
      got = Buffer.concat([got, data])
      while (got.length >= 8 && got.length >= 8 + got.readUInt32LE(4)) {
        const kind = got.readUInt32LE(0)
        const end = 8 + got.readUInt32LE(4)
        const body = JSON.parse(got.subarray(8, end).toString())
        got = got.subarray(end)
        if (kind === 4) assert.deepEqual(body, { still: 'there' })
        else if (kind === 0) {
          if (body.client_id === APPLICATION) this.write(1, { cmd: 'DISPATCH', evt: 'READY', data: { v: 1, user: { id: ME, username: 'secret' } } })
          else this.write(2, { code: 4000, message: 'Invalid Client ID' })
        } else {
          const { cmd, evt, args, nonce } = body
          this.asked.push({ cmd, evt, args })
          try {
            if (!in_ && cmd !== 'AUTHORIZE' && cmd !== 'AUTHENTICATE') throw new Refused(4006, 'Not authenticated or invalid scope')
            const answer = await this.answerTo(cmd, evt, args)
            if (cmd === 'AUTHENTICATE') in_ = true
            this.write(1, { cmd, nonce, evt: null, data: answer })
          } catch (e) {
            if (!(e instanceof Refused)) throw e
            this.write(1, { cmd, nonce, evt: 'ERROR', data: { code: e.code, message: e.message } })
          }
        }
      }
    })
  }

  private async answerTo(cmd: string, evt: string, args: any): Promise<unknown> {
    const show = (c?: Channel) => c ? { id: c.id, type: c.type, name: c.name, guild_id: c.guild_id, voice_states: c.people.map(this.state) } : null
    switch (cmd) {
      case 'AUTHORIZE': {
        assert.equal(args.client_id, APPLICATION)
        assert.equal(args.code_challenge_method, 'S256')
        if (!this.tester || (!this.screens && args.scopes.includes('rpc.screenshare.read'))) throw new Refused(5000, 'OAuth2 Error: invalid_scope: The requested scope is invalid')
        this.questions++
        const yes = await new Promise<boolean>((done) => (this.answer = done))
        if (!yes) throw new Refused(5000, 'OAuth2 Error: access_denied: The resource owner denied the request')
        this.scopes = args.scopes
        this.code = { code: `secret-code-${this.questions}`, challenge: args.code_challenge }
        return { code: this.code.code }
      }
      case 'AUTHENTICATE':
        if (!this.keys.has(args.access_token)) throw new Refused(4009, 'Invalid OAuth2 token')
        return { user: { id: ME, username: 'secret' }, scopes: this.scopes }
      case 'SUBSCRIBE':
      case 'UNSUBSCRIBE':
        if (evt === 'SCREENSHARE_STATE_UPDATE' && !this.scopes.includes('rpc.screenshare.read')) throw new Refused(4006, 'Not authenticated or invalid scope')
        this.heard[cmd === 'SUBSCRIBE' ? 'add' : 'delete'](`${evt}${args.channel_id ?? ''}`)
        return { evt }
      case 'GET_VOICE_SETTINGS':
        return this.voice
      case 'SET_VOICE_SETTINGS':
        this.before ??= { mute: this.mute, deaf: this.deaf }
        this.settings(args)
        return this.voice
      case 'GET_SELECTED_VOICE_CHANNEL':
        return show(this.channel())
      case 'GET_CHANNEL':
        return show(this.channel(args.channel_id))
      case 'GET_GUILD':
        assert.equal(args.guild_id, SERVER)
        return { id: SERVER, name: 'Raccoon Club', icon_url: null }
      case 'SET_USER_VOICE_SETTINGS': {
        const person = this.channel()?.people.find((p) => p.id === args.user_id)
        if (!person || !Number.isInteger(args.volume) || args.volume < 0 || args.volume > 200) throw new Refused(4000, 'Invalid payload')
        person.volume = args.volume
        return { user_id: person.id, volume: person.volume }
      }
      case 'SELECT_VOICE_CHANNEL':
        if (args.channel_id && this.here) throw new Refused(5003, 'User is already joined to a voice channel.')
        if (args.channel_id && !this.channel(args.channel_id)) throw new Refused(4005, 'Invalid channel')
        this.go(args.channel_id)
        return show(this.channel())
    }
    throw new Refused(4002, `Invalid command: ${cmd}`)
  }

  // ---- the website

  private website(path: string, text: string) {
    const json = (status: number, body: object) => ({ status, type: 'application/json', body: JSON.stringify(body) as string | Buffer })
    if (path.startsWith('/avatars/')) {
      this.faces.push(path)
      return { status: 200, type: 'image/png', body: readFileSync('../assets/icon/web-192.png') as string | Buffer }
    }
    const form = Object.fromEntries(new URLSearchParams(text))
    assert.equal(form.client_id, APPLICATION)
    if (path === '/oauth2/token/revoke') {
      this.keys.delete(form.token!)
      return json(200, {})
    }
    assert.equal(path, '/oauth2/token')
    if (this.refuses) return json(400, { error: this.refuses })
    if (form.grant_type === 'refresh_token') {
      if (form.refresh_token !== this.refresh) return json(400, { error: 'invalid_grant' })
    } else {
      assert.equal(form.redirect_uri, BACK)
      assert.equal(createHash('sha256').update(form.code_verifier!).digest('base64url'), this.code.challenge)
      if (form.code !== this.code.code) return json(400, { error: 'invalid_grant' })
    }
    const n = ++this.given
    this.refresh = `secret-refresh-${n}`
    this.keys.add(`secret-access-${n}`)
    return json(200, { access_token: `secret-access-${n}`, refresh_token: this.refresh, expires_in: this.lasts, token_type: 'Bearer', scope: this.scopes.join(' ') })
  }
}

export const discord = new Discord()
discord.channels = [
  { id: '333333333333333331', type: 2, name: 'Evening squad', guild_id: SERVER, people: [] },
  { id: '333333333333333332', type: 2, name: 'Quiet corner', guild_id: SERVER, people: [] },
  { id: '333333333333333333', type: 1, name: '', guild_id: null, people: [] },
]
