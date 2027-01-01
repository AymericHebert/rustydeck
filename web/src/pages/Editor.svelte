<script lang="ts">
  // The editor in the PC's own browser. It opens only on the PC, and needs no permission.
  import { onMount } from 'svelte'
  import App from '../deck/App.svelte'
  import { Remote } from '../deck/remote.svelte.ts'

  const remote = new Remote(`ws://${location.host}/api/pc/live`, { current: '', works: () => {}, wrong: () => false })
  const deck = remote.deck
  onMount(() => remote.start())

  // There is nothing else to do here. Also after the PC refused a change
  $effect(() => {
    if (remote.mayEdit && deck.pages.length && !deck.editing) deck.edit(true)
  })
  $effect(() => {
    const now = JSON.stringify(deck.saved)
    const timer = setTimeout(() => remote.save(now), 400)
    return () => clearTimeout(timer)
  })

  async function leave() {
    remote.save(JSON.stringify(deck.saved))
    for (let i = 0; i < 20 && !remote.allSaved; i++) await new Promise((r) => setTimeout(r, 100))
    if (remote.allSaved || confirm('The last change could not be saved. Leave anyway?')) location.href = '/pc'
  }
</script>

{#if deck.pages.length}<App {deck} away={remote.state !== 'connected'} {leave} />{/if}
