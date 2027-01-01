<script lang="ts">
  // The page on the PC itself: adds and removes iPads, and allows editing. Matches `pc` in `src/server.rs`.
  import { onMount } from 'svelte'
  import type { Wallpaper as Choice } from '../deck/deck.svelte.ts'
  import { Tools } from '../deck/tools.svelte.ts'
  import Wallpaper from '../deck/Wallpaper.svelte'
  import WallpaperPicker from '../deck/WallpaperPicker.svelte'

  interface Link { url: string; qr: string }
  interface Device { id: string; name: string; connected: boolean; lastSeen: number; asksToEdit: boolean; editingSeconds: number }
  interface Info {
    version: string
    setup: Link | null
    pair: Link | null
    code: { digits: string | null; seconds: number } | null
    devices: Device[]
    needCertificate: Device[]
    publicNetworks: string[]
    problems: string[]
    wallpaper: Choice
  }

  const tools = new Tools(() => undefined)
  let info = $state<Info | null>(null)
  let gone = $state(false)
  let adding = $state(false)
  /** The iPads that were there when adding began. Another one means that it worked. */
  let before = $state<string[]>([])
  let removing = $state('')
  let problem = $state('')

  const added = $derived(adding ? info?.devices.find((d) => !before.includes(d.id)) : undefined)
  const old = $derived(info?.needCertificate ?? [])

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

  async function send(path: string, body?: object, method = 'POST') {
    problem = ''
    try {
      const reply = await fetch(`/api/pc/${path}`, {
        method,
        ...(body && { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
      })
      if (!reply.ok) problem = await reply.text()
    } catch {
      gone = true
    }
    await refresh()
  }

  async function add() {
    if (!info) await refresh()
    before = info?.devices.map((d) => d.id) ?? []
    await send('code')
    adding = true
  }

  async function stopAdding() {
    adding = false
    if (location.hash) history.replaceState(null, '', location.pathname)
    await send('code', undefined, 'DELETE')
  }

  onMount(() => {
    // The tray's “Show QR code”
    const hash = () => void (location.hash === '#qr' && add())
    void refresh().then(hash)
    const timer = setInterval(refresh, 1000)
    addEventListener('hashchange', hash)
    return () => {
      clearInterval(timer)
      removeEventListener('hashchange', hash)
    }
  })

  const svg = (code: string) => `data:image/svg+xml;utf8,${encodeURIComponent(code)}`
  const time = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  const when = (s: number) => new Date(s * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
</script>

<Wallpaper wallpaper={info?.wallpaper} url={(id) => tools.url(id)} />
<main>
  <header>
    <img src="/rustydeck.svg" alt="" width="64" height="64" />
    <div>
      <h1>rustydeck</h1>
      <span class="soft">{info ? `Version ${info.version}, running on this PC` : 'Starting…'}</span>
    </div>
  </header>

  {#if gone}
    <p class="card warn" role="alert"><strong>rustydeck isn't running.</strong> Open rustydeck.exe again. This page then continues by itself.</p>
  {/if}
  {#each [...(info?.problems ?? []), ...(problem ? [problem] : [])] as text (text)}
    <p class="card warn" role="alert">{text}</p>
  {/each}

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

  {#if old.length && !adding}
    <div class="card warn" role="alert">
      <h2>{old.map((d) => d.name).join(', ')} may need the new certificate</h2>
      <p>
        rustydeck made a new one, because the old one was about to expire or this PC was renamed. If the deck doesn't open any more, press
        <b>Add an iPad</b> and do step 1.
      </p>
    </div>
  {/if}

  {#if info && adding}
    <section class="card">
      {#if added}
        <h2 role="status">{added.name} is paired</h2>
        <p>Follow the steps on it, to put rustydeck on its Home Screen.</p>
        <p><button class="main" onclick={stopAdding}>Done</button></p>
      {:else}
        <div class="steps">
          {#if info.setup}
            <div>
              <h2>1. Prepare the iPad</h2>
              <p class="soft">Skip this if it already opened rustydeck before.</p>
              <img class="qr" src={svg(info.setup.qr)} alt="QR code for {info.setup.url}" />
              <p>Point the iPad's <b>Camera</b> at this code, and tap the yellow link.</p>
              <p class="soft">Or open <code>{info.setup.url}</code> in Safari.</p>
            </div>
          {/if}
          <div>
            <h2>2. Pair it</h2>
            {#if info.pair && info.code?.digits}
              <p class="soft">This code works once, for {time(info.code.seconds)} more minutes.</p>
              <img class="qr" src={svg(info.pair.qr)} alt="QR code for pairing" />
              <p>Point the <b>Camera</b> at this code, or type these digits on the iPad:</p>
              <strong class="digits">{info.code.digits}</strong>
            {:else if info.code}
              <p>Somebody typed a wrong code too many times. If that wasn't you, check who uses your network.</p>
              <p><button class="main" onclick={add}>Make a new code</button></p>
            {:else if !info.pair && info.problems.length}
              <p>This doesn't work yet. The message above says why.</p>
            {:else}
              <p>The code has expired.</p>
              <p><button class="main" onclick={add}>Make a new code</button></p>
            {/if}
          </div>
        </div>
        <p class="end"><button onclick={stopAdding}>Cancel</button></p>
      {/if}
    </section>
  {/if}

  {#if info}
    <section class="card">
      <div class="top">
        <h2>Your iPads</h2>
        {#if !adding}<button class="main" onclick={add}>Add an iPad</button>{/if}
      </div>
      {#each info.devices as d (d.id)}
        <div class={['device', { asks: d.asksToEdit }]}>
          <div>
            <strong>{d.name}</strong>
            <span class="soft">{d.connected ? 'Connected' : `Last here ${when(d.lastSeen)}`}</span>
            {#if d.asksToEdit}<span class="ask" role="status">Wants to edit the deck</span>{/if}
          </div>
          {#if removing === d.id}
            <span>It will have to pair again.</span>
            <button onclick={() => (removing = '')}>Cancel</button>
            <button class="danger" onclick={() => send('remove', { id: d.id }).then(() => (removing = ''))}>Remove {d.name}</button>
          {:else}
            {#if d.editingSeconds}
              <span class="soft">May edit for {time(d.editingSeconds)}</span>
              <button onclick={() => send('editing', { id: d.id, allow: false })}>Stop editing</button>
            {:else}
              <button class={{ main: d.asksToEdit }} onclick={() => send('editing', { id: d.id, allow: true })}>Allow editing</button>
            {/if}
            <button onclick={() => (removing = d.id)}>Remove</button>
          {/if}
        </div>
      {:else}
        <p class="soft">None yet.</p>
      {/each}
    </section>
    {#if !adding}
      <section class="card">
        <div class="top">
          <div>
            <h2>Your deck</h2>
            <p class="soft">Change pages and tiles here, with mouse and keyboard. The iPad follows at once.</p>
          </div>
          <a class="button main" href="/editor">Edit the deck</a>
        </div>
      </section>
      <section class="card">
        <h2>Wallpaper of this page</h2>
        <p class="soft">The deck has its own. To change that one, press “Edit the deck”, then “Deck”.</p>
        <div class="wallpapers"><WallpaperPicker {tools} value={info.wallpaper} choose={(wallpaper) => void send('wallpaper', wallpaper)} /></div>
      </section>
    {/if}
  {/if}
</main>

<style>
  .steps { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 32px; }
  .qr { display: block; width: 240px; height: 240px; margin: 14px 0; border-radius: var(--round-small); background: #fff; }
  .digits { font-size: 44px; font-weight: 600; line-height: 1.3; letter-spacing: 0.16em; font-variant-numeric: tabular-nums; }
  .end { display: flex; justify-content: flex-end; }
  .top { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
  .device { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--track); }
  .device > div { display: grid; flex: 1 1 200px; }
  .top .button { flex: none; }
  .wallpapers { max-width: 620px; margin-top: 14px; }
  .ask { color: var(--coral); font-weight: 600; }
  .danger { color: var(--danger); }
</style>
