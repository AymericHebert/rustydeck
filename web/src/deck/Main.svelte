<script lang="ts">
  // What the iPad opens: pairing first, then the deck.
  import { onMount } from 'svelte'
  import App from './App.svelte'
  import Dialog from './Dialog.svelte'
  import { Keys } from './keys.ts'
  import Pair from './Pair.svelte'
  import { Remote } from './remote.svelte.ts'
  import Wallpaper from './Wallpaper.svelte'

  const remote = new Remote(`wss://${location.host}/live`, new Keys())
  const deck = remote.deck
  onMount(() => remote.start())

  // Saves a moment after the last change, and at once when editing ends
  $effect(() => {
    const now = JSON.stringify(deck.pages)
    const timer = setTimeout(() => remote.save(now), deck.editing ? 400 : 0)
    return () => clearTimeout(timer)
  })

  // Keeps the screen on. The iPad ends this whenever the page is hidden.
  $effect(() => {
    if (!remote.paired || !('wakeLock' in navigator)) return
    const hold = () => document.visibilityState === 'visible' && navigator.wakeLock.request('screen').catch(() => {})
    void hold()
    document.addEventListener('visibilitychange', hold)
    return () => document.removeEventListener('visibilitychange', hold)
  })

  const homeScreen = matchMedia('(display-mode: standalone)').matches || ('standalone' in navigator && navigator.standalone === true)
  let guide = $state(!homeScreen && navigator.maxTouchPoints > 0 && !localStorage.getItem('guided'))
  function closeGuide() {
    guide = false
    localStorage.setItem('guided', 'yes')
  }
</script>

{#if remote.paired === false}
  <Pair />
{:else if deck.pages.length}
  <App {deck} away={remote.state !== 'connected'} />
  {#if guide}
    <Dialog title="Put rustydeck on your Home Screen" close={closeGuide}>
      <p>It then fills the whole screen, and opens like an app.</p>
      <ol>
        <li>Tap the <b>Share</b> button in Safari's bar. If you don't see it, tap <b>•••</b> first.</li>
        <li>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
        <li>Open <b>rustydeck</b> from the Home Screen.</li>
      </ol>
      {#snippet buttons()}<button type="button" class="main" onclick={closeGuide}>OK</button>{/snippet}
    </Dialog>
  {/if}
{:else}
  <div class="app"><Wallpaper /><p class="message" role="status">Looking for your PC…</p></div>
{/if}
