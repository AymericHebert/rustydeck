<script lang="ts">
  // Connecting Discord, once. The owner says yes in Discord itself.
  import type { Snippet } from 'svelte'
  import type { Computer } from './computer.svelte.ts'

  const { computer, title }: { computer: Computer; /** As on the other cards */ title: Snippet<[string, string, string]> } = $props()
  const now = $derived(computer.info?.discord)
  const connected = $derived(now?.state === 'ready' || now?.state === 'closed')
  /** What the owner has typed, if anything */
  let typed = $state<string>()
  const application = $derived(typed ?? now?.application ?? '')
</script>

<section class="card" aria-label="Discord">
  {@render title('discord-logo', 'Discord', 'For the tile “Discord call”. Discord asks you once whether rustydeck may see your voice calls and change them.')}
  <div class="discord">
    {#if connected}
      <p><i class={['dot', now?.state]}></i> {now?.state === 'closed' ? 'Connected. Discord is not open just now.' : 'Connected.'}</p>
      <p class="soft">When rustydeck closes, Discord forgets what rustydeck changed. If you muted yourself with the deck, look at Discord before you speak on.</p>
      <div><button type="button" class="push" onclick={() => computer.forgetDiscord()}>Disconnect Discord</button></div>
    {:else if now?.state === 'asking'}
      <p role="status">Look at Discord now. It asks whether rustydeck may have access. Choose <b>Authorize</b> there.</p>
      <div><button type="button" class="push" onclick={() => computer.forgetDiscord()}>Cancel</button></div>
    {:else}
      <form onsubmit={(e) => { e.preventDefault(); void computer.connectDiscord(application) }}>
        <input class="field" aria-label="Application ID" placeholder="Application ID" inputmode="numeric" autocomplete="off" value={application} oninput={(e) => (typed = e.currentTarget.value)} />
        <button type="submit" class="push main" disabled={!application.trim()}>Connect Discord</button>
      </form>
      <details>
        <summary>Where do I get the Application ID?</summary>
        <ol>
          <li>Open <b>discord.com/developers/applications</b> in your browser, and sign in.</li>
          <li>Click your application. If you have none yet, click <b>New Application</b>, and give it any name.</li>
          <li>Click <b>OAuth2</b> on the left. Turn on <b>Public Client</b>. Under <b>Redirects</b>, add <b class="exact">http://127.0.0.1/callback</b>. Click <b>Save Changes</b>.</li>
          <li>Click <b>General Information</b> on the left. Under <b>Application ID</b>, click <b>Copy</b>, and paste it here.</li>
        </ol>
      </details>
    {/if}
    {#if now?.problem && now.state !== 'asking'}<p class="danger" role="alert">{now.problem}</p>{/if}
  </div>
</section>

<style>
  /* As in Settings.svelte */
  .card { padding: 18px 20px; border: 1px solid var(--line); border-radius: 10px; background: var(--side); }
  .discord { display: grid; gap: 10px; max-width: 640px; margin: 16px 0 0 30px; }
  form { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 8px; }
  ol { margin: 8px 0 0; padding-left: 20px; }
  li { margin-bottom: 6px; }
  .exact { user-select: text; }
  .closed { background: var(--soft); }
</style>
