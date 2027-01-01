<script lang="ts">
  import { onMount } from 'svelte'
  import type { Delay } from './delay.ts'
  import { lookAround, type Report } from './device.ts'
  import { Live, type LiveState } from './live.ts'
  import { playTestVideo, type VideoResult } from './video.ts'

  const device = lookAround()
  const socketAddress = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/live`

  let connection = $state<LiveState>('connecting')
  let reconnections = $state(0)
  let delay = $state<Delay | null>(null)
  let video = $state<VideoResult | null>(null)
  let screenOn = $state('')
  let element: HTMLVideoElement
  let stopVideo = $state<(() => void) | null>(null)

  const live = new Live(socketAddress, () => {
    const justConnected = live.state === 'connected' && connection !== 'connected'
    connection = live.state
    reconnections = live.reconnections
    delay = live.delays.summary()
    if (justConnected) report()
  })

  function report() {
    const report: Report = { ...device, reconnections: live.reconnections, delay: live.delays.summary(), video: video && { ...video } }
    live.send({ type: 'report', report })
  }

  onMount(() => {
    const back = () => document.visibilityState === 'visible' && live.hurry()
    const online = () => live.hurry()
    document.addEventListener('visibilitychange', back)
    addEventListener('online', online)
    live.start()
    const reporter = setInterval(report, 3000)
    return () => {
      document.removeEventListener('visibilitychange', back)
      removeEventListener('online', online)
      clearInterval(reporter)
      live.stop()
      stopVideo?.()
    }
  })

  function toggleVideo() {
    if (stopVideo) {
      stopVideo()
      stopVideo = null
    } else {
      stopVideo = playTestVideo(element, (result) => {
        video = result
        if (!['connecting', 'new', 'connected', 'playing'].includes(result.state)) stopVideo = null
        report()
      })
    }
  }

  async function keepScreenOn() {
    try {
      const lock = await navigator.wakeLock.request('screen')
      screenOn = 'Works. The screen stays on while this page is open.'
      lock.addEventListener('release', () => (screenOn = 'Ended.'))
    } catch (e) {
      screenOn = `Did not work: ${e instanceof Error ? e.message : String(e)}`
    }
  }

  const states = { connected: 'Connected to your PC', connecting: 'Connecting…', waiting: 'Connection lost. Trying again…' }
  const checks = [
    { name: 'Opened from the Home Screen', ok: device.homeScreen },
    { name: 'Fills the whole screen', ok: device.fullScreen },
    { name: 'Key is in the address', ok: device.keyInAddress },
    { name: 'Key was saved earlier', ok: device.keySaved },
    { name: 'Secure connection (https)', ok: device.secure },
  ]
</script>

<main>
  <header>
    <img src="/rustydeck.svg" alt="" width="56" height="56" />
    <div>
      <h1>rustydeck</h1>
      <span class="soft">Test page. It can't control anything on your PC yet.</span>
    </div>
  </header>

  <section class="card status" data-state={connection} role="status">
    <span class="dot"></span>
    <div>
      <h2>{states[connection]}</h2>
      <span class="soft">{location.host} · reconnected {reconnections} {reconnections === 1 ? 'time' : 'times'}</span>
    </div>
    <div class="delay">
      <strong>{delay ? `${delay.median} ms` : '–'}</strong>
      <span class="soft">{delay ? `round trip · slowest ${delay.max} ms` : 'round trip'}</span>
    </div>
  </section>

  <div class="columns">
    <section class="card">
      <h2>Checks</h2>
      <ul>
        {#each checks as check (check.name)}
          <li><span class={['mark', { ok: check.ok }]}>{check.ok ? 'Yes' : 'No'}</span>{check.name}</li>
        {/each}
      </ul>
      <p class="soft">Opened {device.visits} {device.visits === 1 ? 'time' : 'times'} since {new Date(device.firstSeen * 1000).toLocaleString()}.</p>
    </section>

    <section class="card">
      <h2>Video test</h2>
      <video bind:this={element} muted playsinline autoplay hidden={!stopVideo}></video>
      <p class="soft" data-video={video?.state}>
        {#if video}{video.state}{video.frames ? ` · ${video.frames} frames · ${video.fps} per second · ${video.size} · ${video.codec}` : ''}
        {:else}Plays a short moving picture from your PC.{/if}
      </p>
      <button onclick={toggleVideo}>{stopVideo ? 'Stop video' : 'Start video test'}</button>
    </section>

    {#if device.secure}
      <section class="card">
        <h2>Screen stays on</h2>
        <p class="soft">{screenOn || 'Tap to test.'}</p>
        <button onclick={keepScreenOn}>Keep screen on</button>
      </section>
    {/if}
  </div>
</main>

<style>
  header { display: flex; align-items: center; gap: 16px; margin-bottom: 20px; }
  .status { display: flex; align-items: center; gap: 16px; margin-bottom: 16px; }
  .status h2 { margin: 0; }
  .dot { flex: none; width: 16px; height: 16px; border-radius: 50%; background: var(--accent); }
  [data-state='connected'] .dot { background: #35b86b; }
  .delay { margin-left: auto; text-align: right; display: grid; font-variant-numeric: tabular-nums; }
  .delay strong { font-size: 26px; line-height: 1.2; }
  .columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); gap: 16px; align-items: start; }
  ul { list-style: none; margin: 0 0 10px; padding: 0; }
  li { display: flex; align-items: center; gap: 12px; min-height: 36px; }
  .mark { width: 40px; font-weight: 700; color: var(--soft); }
  .mark.ok { color: light-dark(#1b7f45, #5fd692); }
  video { width: 100%; aspect-ratio: 16 / 9; border-radius: 12px; background: #000; margin-bottom: 10px; }
  video[hidden] { display: none; }
</style>
