import { Delays } from './delay.ts'

export type LiveState = 'connecting' | 'connected' | 'waiting'

const PING_EVERY = 1000
/** No answer for this long means that the connection is gone, even if the browser hasn't noticed. Safari often doesn't. */
const SILENCE = 4000
const WAITS = [300, 1000, 2000, 3000]

/** The connection to the PC. It comes back by itself after Wi-Fi drops or the PC sleeps. */
export class Live {
  state: LiveState = 'waiting'
  reconnections = 0
  readonly delays = new Delays()

  private socket: WebSocket | undefined
  private heard = 0
  private tries = 0
  private wasConnected = false
  private pings = new Map<number, number>()
  private nextPing = 0
  private retry: ReturnType<typeof setTimeout> | undefined
  private ticker: ReturnType<typeof setInterval> | undefined

  constructor(
    private readonly address: string,
    private readonly changed: () => void,
  ) {}

  start() {
    this.ticker = setInterval(() => this.tick(), PING_EVERY)
    this.connect()
  }

  stop() {
    clearInterval(this.ticker)
    clearTimeout(this.retry)
    this.drop()
  }

  /** Call when the page comes back to the front or the network returns. */
  hurry() {
    this.tries = 0
    if (this.state === 'waiting') this.connect()
    else this.tick()
  }

  send(message: object): boolean {
    if (this.socket?.readyState !== WebSocket.OPEN) return false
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
    socket.onopen = () => {
      this.heard = performance.now()
      this.tries = 0
      if (this.wasConnected) this.reconnections++
      this.wasConnected = true
      this.set('connected')
      this.ping()
    }
    socket.onmessage = (event) => this.receive(String(event.data))
    socket.onclose = () => this.lost()
  }

  private tick() {
    if (this.state === 'waiting') return
    if (performance.now() - this.heard > SILENCE) this.lost()
    else this.ping()
  }

  private ping() {
    const n = this.nextPing++
    if (this.send({ type: 'ping', n })) this.pings.set(n, performance.now())
  }

  private receive(text: string) {
    this.heard = performance.now()
    const message = JSON.parse(text) as { type: string; n: number }
    const sent = this.pings.get(message.n)
    if (message.type !== 'pong' || sent === undefined) return
    this.pings.delete(message.n)
    this.delays.add(this.heard - sent)
    this.changed()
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
    this.pings.clear()
    if (!old) return
    old.onopen = old.onmessage = old.onclose = null
    old.close()
  }

  private set(state: LiveState) {
    this.state = state
    this.changed()
  }
}
