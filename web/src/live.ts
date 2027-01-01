export type LiveState = 'connecting' | 'connected' | 'waiting'
export type Message = { type: string } & Record<string, unknown>

export interface Listener {
  /** The first thing to say. The PC answers `welcome`, or nothing works. */
  hello: () => object
  message: (message: Message) => void
  changed: () => void
}

const PING_EVERY = 1000
/** No answer for this long means that the connection is gone, even if the browser hasn't noticed. Safari often doesn't. */
const SILENCE = 4000
const WAITS = [300, 1000, 2000, 3000]

/** The connection to the PC. It comes back by itself after Wi-Fi drops or the PC sleeps. */
export class Live {
  state: LiveState = 'waiting'

  private socket: WebSocket | undefined
  private heard = 0
  private tries = 0
  private nextPing = 0
  private retry: ReturnType<typeof setTimeout> | undefined
  private ticker: ReturnType<typeof setInterval> | undefined

  constructor(
    private readonly address: string,
    private readonly on: Listener,
  ) {}

  start() {
    clearInterval(this.ticker)
    this.ticker = setInterval(() => this.tick(), PING_EVERY)
    this.connect()
  }

  stop() {
    clearInterval(this.ticker)
    clearTimeout(this.retry)
    this.drop()
    this.set('waiting')
  }

  /** Call when the page comes back to the front or the network returns. */
  hurry() {
    this.tries = 0
    if (this.state === 'waiting') this.connect()
    else this.tick()
  }

  /** Says whether it was sent. */
  send(message: object): boolean {
    if (this.state !== 'connected' || this.socket?.readyState !== WebSocket.OPEN) return false
    this.socket.send(JSON.stringify(message))
    return true
  }

  private connect() {
    clearTimeout(this.retry)
    this.drop()
    this.heard = performance.now()
    this.set('connecting')
    const socket = new WebSocket(this.address)
    this.socket = socket
    socket.onopen = () => socket.send(JSON.stringify(this.on.hello()))
    socket.onmessage = (event) => this.receive(String(event.data))
    socket.onclose = () => this.lost()
  }

  private tick() {
    if (this.state === 'waiting') return
    if (performance.now() - this.heard > SILENCE) this.lost()
    else this.send({ type: 'ping', n: this.nextPing++ })
  }

  private receive(text: string) {
    this.heard = performance.now()
    const message = JSON.parse(text) as Message
    if (message.type === 'welcome') {
      this.tries = 0
      this.set('connected')
    }
    if (message.type !== 'pong') this.on.message(message)
  }

  private lost() {
    this.drop()
    const wait = WAITS[Math.min(this.tries++, WAITS.length - 1)]
    clearTimeout(this.retry)
    this.retry = setTimeout(() => this.connect(), wait)
    this.set('waiting')
  }

  private drop() {
    const old = this.socket
    this.socket = undefined
    if (!old) return
    old.onopen = old.onmessage = old.onclose = null
    old.close()
  }

  private set(state: LiveState) {
    this.state = state
    this.on.changed()
  }
}
