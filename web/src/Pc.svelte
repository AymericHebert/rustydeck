<script lang="ts">
  import { onMount } from 'svelte'
  import type { Report } from './device.ts'

  interface Link { url: string; qr: string; label: string; direct: boolean }
  type Visitor = Report & { connected: boolean; last_seen: number }
  interface Info {
    version: string
    named: Link | null
    numbered: Link[]
    secure: Link | null
    publicNetworks: string[]
    visitors: Visitor[]
  }

  let info = $state<Info | null>(null)
  let gone = $state(false)
  let chosen = $state('')
  let copied = $state('')
  let qrOnly = $state(location.hash === '#qr')

  const choices = $derived(
    info
      ? [
          ...(info.named ? [{ id: 'name', title: 'Name', ...info.named }] : []),
          ...info.numbered.map((l) => ({ id: l.url, title: l.direct ? 'Number (direct cable)' : 'Number', ...l })),
          ...(info.secure ? [{ id: 'secure', title: 'Secure (https)', ...info.secure }] : []),
        ]
      : [],
  )
  const link = $derived(choices.find((c) => c.id === chosen) ?? choices[0])

  async function refresh() {
    try {
      const reply = await fetch('/api/pc')
      if (!reply.ok) throw new Error(await reply.text())
      info = await reply.json()
      gone = false
    } catch {
      gone = true
    }
  }

  onMount(() => {
    void refresh()
    const timer = setInterval(refresh, 1500)
    const hash = () => (qrOnly = location.hash === '#qr')
    addEventListener('hashchange', hash)
    return () => {
      clearInterval(timer)
      removeEventListener('hashchange', hash)
    }
  })

  async function copyResults() {
    if (!info) return
    const networks = info.numbered.map((l) => (l.direct ? `${l.label} (direct)` : l.label))
    const results = { version: info.version, networks, publicNetworks: info.publicNetworks, visitors: info.visitors }
    await navigator.clipboard.writeText(JSON.stringify(results, null, 1))
    copied = 'Copied. Paste it into the chat with Claude.'
  }

  const where = (v: Visitor) => `${v.homeScreen ? 'Home Screen' : 'Browser'}${v.secure ? ', https' : ''}`
  const svg = (code: string) => `data:image/svg+xml;utf8,${encodeURIComponent(code)}`
</script>

<main>
  <header>
    <img src="/rustydeck.svg" alt="" width="56" height="56" />
    <div>
      <h1>rustydeck</h1>
      <span class="soft">{info ? `Version ${info.version}, running on this PC` : 'Starting…'}</span>
    </div>
  </header>

  {#if gone}
    <p class="card warn" role="alert"><strong>rustydeck isn't running.</strong> Open rustydeck.exe again. This page then continues by itself.</p>
  {/if}

  {#if info?.publicNetworks.length}
    <div class="card warn" role="alert">
      <h2>Windows is blocking the iPad on “{info.publicNetworks.join('”, “')}”</h2>
      <p>Windows treats this network as public. If this is your home network:</p>
      <ol>
        <li>Press <b>Start</b> and open <b>Settings</b>.</li>
        <li>Click <b>Network &amp; internet</b>, then <b>Ethernet</b> (or <b>Wi-Fi</b>, then your network's properties).</li>
        <li>Under <b>Network profile type</b>, choose <b>Private network</b>.</li>
      </ol>
    </div>
  {/if}

  {#if link}
    <section class="card connect">
      <img class="qr" src={svg(link.qr)} alt="QR code for {link.url}" width="260" height="260" />
      <div>
        <h2>Open rustydeck on the iPad</h2>
        <div class="choices" role="group" aria-label="Kind of address">
          {#each choices as choice (choice.id)}
            <button class={{ other: choice !== link }} aria-pressed={choice === link} onclick={() => (chosen = choice.id)}>{choice.title}</button>
          {/each}
        </div>
        <ol>
          {#if link.id === 'secure'}
            <li>In Safari on the iPad, open <code>{info?.named?.url.split('#')[0]}rustydeck.cer</code> and tap <b>Allow</b>.</li>
            <li>Open the iPad's <b>Settings</b> and tap <b>Profile Downloaded</b>, then <b>Install</b>.</li>
            <li>Go to <b>General → About → Certificate Trust Settings</b> and switch on the one that starts with <b>rustydeck</b>.</li>
            <li>Scan this code with the <b>Camera</b>.</li>
          {:else}
            <li>Open the <b>Camera</b> on the iPad and point it at this code.</li>
            <li>Tap the yellow link. Safari opens the page.</li>
          {/if}
        </ol>
        <p class="soft">{link.label}</p>
        <p class="soft"><code>{link.url.split('#')[0]}</code></p>
      </div>
    </section>
  {/if}

  {#if info && !qrOnly}
    <section class="card">
      <div class="top">
        <h2>Test results</h2>
        <button onclick={copyResults} disabled={!info.visitors.length}>Copy results</button>
      </div>
      <p class="soft" role="status">{copied || (info.visitors.length ? '' : 'Nothing yet. Open the page on the iPad.')}</p>
      {#if info.visitors.length}
        <div class="scroll">
          <table>
            <thead><tr><th>Opened from</th><th>Address</th><th>Now</th><th>Key in address</th><th>Key saved</th><th>Reconnected</th><th>Round trip</th><th>Video</th></tr></thead>
            <tbody>
              {#each info.visitors as v (v.id)}
                <tr>
                  <td>{where(v)}</td>
                  <td>{v.address}</td>
                  <td>{v.connected ? 'Connected' : 'Away'}</td>
                  <td>{v.keyInAddress ? 'Yes' : 'No'}</td>
                  <td>{v.keySaved ? 'Yes' : 'No'}</td>
                  <td>{v.reconnections}</td>
                  <td>{v.delay ? `${v.delay.median} ms` : '–'}</td>
                  <td>{v.video ? `${v.video.state}${v.video.frames ? `, ${v.video.fps}/s` : ''}` : 'Not tried'}</td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>
  {/if}
</main>

<style>
  header { display: flex; align-items: center; gap: 16px; margin-bottom: 20px; }
  .card { margin: 0 0 16px; }
  .warn { border: 2px solid var(--accent); }
  .connect { display: flex; flex-wrap: wrap; gap: 28px; }
  .connect > div { flex: 1 1 320px; min-width: 0; }
  .qr { border-radius: 12px; background: #fff; }
  .choices { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
  .other { background: var(--line); color: var(--text); }
  ol { margin: 0 0 12px; padding-left: 22px; }
  li { margin-bottom: 6px; }
  code { overflow-wrap: anywhere; }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
  .scroll { overflow-x: auto; }
  table { border-collapse: collapse; width: 100%; font-size: 15px; }
  th, td { text-align: left; padding: 8px 12px 8px 0; border-top: 1px solid var(--line); white-space: nowrap; }
  th { border-top: 0; color: var(--soft); font-weight: 500; }
</style>
