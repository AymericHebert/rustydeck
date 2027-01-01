<script lang="ts">
  // Shown until this iPad is paired. The code is on the PC's screen.
  import { onMount } from 'svelte'
  import './app.css'
  import { scannedCode, useNewKey } from './keys.ts'
  import Wallpaper from './Wallpaper.svelte'

  let code = $state(scannedCode() ?? '')
  let problem = $state('')
  let busy = $state(false)
  let input: HTMLInputElement

  async function pair() {
    if (busy) return
    busy = true
    problem = ''
    try {
      const reply = await fetch('/api/pair', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ code, name: deviceName() }),
      })
      if (reply.ok) return useNewKey((await reply.json()).key)
      problem = await reply.text()
    } catch {
      problem = 'The PC does not answer. Is rustydeck open there?'
    }
    busy = false
    code = ''
    input.focus()
  }

  // An iPad calls itself a Mac, but no Mac has a touch screen
  const deviceName = () => {
    const agent = navigator.userAgent
    if (/iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return 'iPad'
    return ['iPhone', 'Android', 'Windows', 'Mac', 'Linux'].find((name) => agent.includes(name)) ?? 'Other device'
  }

  onMount(() => void (code && pair()))
</script>

<div class="back">
  <Wallpaper />
  <form
    onsubmit={(e) => {
      e.preventDefault()
      void pair()
    }}
  >
    <img src="/rustydeck.svg" alt="" width="72" height="72" />
    <h1>Pair with your PC</h1>
    <ol>
      <li>On the PC, click the <b>rustydeck icon</b> by the clock.</li>
      <li>Press <b>Add an iPad</b>.</li>
      <li>Type the 6 digits that you see there.</li>
    </ol>
    <input
      bind:this={input}
      value={code}
      aria-label="Code from the PC"
      inputmode="numeric"
      autocomplete="off"
      maxlength="6"
      placeholder="••••••"
      disabled={busy}
      oninput={(e) => {
        code = e.currentTarget.value = e.currentTarget.value.replace(/\D/g, '')
        if (code.length === 6) void pair()
      }}
    />
    <p role="status" class={{ problem }}>{problem || (busy ? 'Pairing…' : '')}</p>
  </form>
</div>

<style>
  .back { position: relative; display: grid; place-items: center; height: 100%; overflow-y: auto; padding: max(var(--pad), env(safe-area-inset-top)) var(--pad); color: var(--ink); font: 500 var(--text)/1.45 var(--font); }
  form { position: relative; display: grid; gap: 14px; justify-items: center; width: min(460px, 100%); padding: 34px; border-radius: var(--round-panel); background: var(--pane-strong); box-shadow: inset 0 0 0 1px var(--edge); }
  h1 { font-size: var(--text-title); font-weight: 600; }
  ol { padding-left: 22px; }
  input { width: 260px; height: 72px; border: 0; border-radius: var(--round-small); background: var(--field); color: inherit; font: 500 40px var(--font); font-variant-numeric: tabular-nums; letter-spacing: 0.2em; text-align: center; }
  p { min-height: 1.45em; text-align: center; }
  .problem { color: var(--danger); }
</style>
