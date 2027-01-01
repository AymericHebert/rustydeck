export interface VideoResult {
  state: string
  frames: number
  dropped: number
  fps: number
  size: string
  codec: string
}

const nothing = { frames: 0, dropped: 0, fps: 0, size: '', codec: '' }

/** Asks the PC for the test clip over WebRTC. Calls `update` every half second until `stop` is called. */
export function playTestVideo(element: HTMLVideoElement, update: (result: VideoResult) => void): () => void {
  if (!('RTCPeerConnection' in window)) {
    update({ ...nothing, state: 'not available' })
    return () => {}
  }
  const connection = new RTCPeerConnection()
  let ended = false
  const end = (state: string, last: Omit<VideoResult, 'state'> = nothing) => {
    if (ended) return
    ended = true
    clearInterval(watcher)
    connection.close()
    element.srcObject = null
    update({ ...last, state })
  }

  let latest: VideoResult = { ...nothing, state: 'connecting' }
  const started = performance.now()
  const watcher = setInterval(async () => {
    const result = await measure(connection)
    if (ended) return
    latest = { ...result, state: result.frames > 0 ? 'playing' : connection.connectionState }
    update(latest)
    if (result.frames === 0 && performance.now() - started > 15_000) end(`no picture after 15 s (${connection.connectionState})`)
  }, 500)
  update(latest)

  connection.addTransceiver('video', { direction: 'recvonly' })
  // Safari may not look for a route without this. See docs/DECISIONS.md
  connection.createDataChannel('start')
  connection.ontrack = (event) => {
    element.srcObject = new MediaStream([event.track])
    element.play().catch((e: unknown) => end(`could not play: ${String(e)}`))
  }
  connection.onconnectionstatechange = () => {
    if (connection.connectionState === 'failed') end('failed', latest)
  }

  void (async () => {
    try {
      await connection.setLocalDescription(await connection.createOffer())
      const reply = await fetch('/api/video', { method: 'POST', body: connection.localDescription!.sdp })
      const text = await reply.text()
      if (!reply.ok) throw new Error(text)
      if (!ended) await connection.setRemoteDescription({ type: 'answer', sdp: text })
    } catch (e) {
      end(`error: ${e instanceof Error ? e.message : String(e)}`.slice(0, 300))
    }
  })()

  return () => end(latest.frames > 0 ? 'worked' : 'stopped', latest)
}

async function measure(connection: RTCPeerConnection): Promise<Omit<VideoResult, 'state'>> {
  const stats = await connection.getStats()
  const result = { ...nothing }
  stats.forEach((entry: RTCInboundRtpStreamStats & { mimeType?: string }) => {
    if (entry.type !== 'inbound-rtp' || entry.kind !== 'video') return
    result.frames = entry.framesDecoded ?? 0
    result.dropped = entry.framesDropped ?? 0
    result.fps = Math.round(entry.framesPerSecond ?? 0)
    result.size = entry.frameWidth ? `${entry.frameWidth}x${entry.frameHeight}` : ''
    result.codec = (stats.get(entry.codecId ?? '') as { mimeType?: string } | undefined)?.mimeType ?? ''
  })
  return result
}
