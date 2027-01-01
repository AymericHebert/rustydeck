<script lang="ts">
  // Plain http, on a new iPad: how to install the certificate. It notices by itself when that has worked.
  import { onMount } from 'svelte'
  import Wallpaper from '../deck/Wallpaper.svelte'

  const LOOK_EVERY = 3000
  let secure = $state<string | null>(null)
  let trusted = $state(false)
  let problem = $state('')

  /** A picture from the https address loads only if this iPad trusts the certificate. */
  function look() {
    if (!secure || trusted || document.visibilityState !== 'visible') return
    const picture = new Image()
    picture.onload = () => (trusted = true)
    picture.src = `${secure}rustydeck-small.svg?${Date.now()}`
  }

  onMount(() => {
    fetch('/api/setup')
      .then((reply) => reply.json())
      .then((found: { secure: string | null }) => {
        secure = found.secure
        if (!secure) problem = 'rustydeck could not prepare its secure address. The rustydeck page on the PC says why.'
        look()
      })
      .catch(() => (problem = 'The PC does not answer. Is rustydeck open there?'))
    const timer = setInterval(look, LOOK_EVERY)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  })
</script>

<Wallpaper />
<main>
  <header>
    <img src="/rustydeck.svg" alt="" width="64" height="64" />
    <div>
      <h1>Set up this iPad</h1>
      <p class="soft">You do this once. It lets the iPad talk to your PC in private, and keeps its screen on.</p>
    </div>
  </header>

  {#if problem}<p class="card warn" role="alert">{problem}</p>{/if}

  {#if trusted}
    <section class="card" role="status">
      <h2>The certificate works</h2>
      <p>Next, pair this iPad with your PC.</p>
      <p><a class="button main" href={secure}>Continue</a></p>
    </section>
  {:else}
    <section class="card">
      <h2>1. Download the certificate</h2>
      <p>Tap the button, then <b>Allow</b>. It can vouch only for your own PC, and for no other website.</p>
      <p><a class="button main" href="/rustydeck.cer">Download the certificate</a></p>
    </section>
    <section class="card">
      <h2>2. Install it</h2>
      <ol>
        <li>Open the iPad's <b>Settings</b>.</li>
        <li>Tap <b>Profile Downloaded</b>, near the top on the left.</li>
        <li>Tap <b>Install</b>, type the iPad's passcode, and tap <b>Install</b> again.</li>
      </ol>
    </section>
    <section class="card">
      <h2>3. Trust it</h2>
      <ol>
        <li>In <b>Settings</b>, tap <b>General</b>, then <b>About</b>.</li>
        <li>At the very bottom, tap <b>Certificate Trust Settings</b>.</li>
        <li>Switch on the one that starts with <b>rustydeck</b>, and tap <b>Continue</b>.</li>
        <li>Come back to this page. It notices by itself, within a few seconds.</li>
      </ol>
    </section>
  {/if}
</main>
