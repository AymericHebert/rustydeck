<script lang="ts">
  // What the owner has to know, above everything else.
  import type { Computer } from './computer.svelte.ts'

  const { computer }: { computer: Computer } = $props()
  const info = $derived(computer.info)
  const old = $derived(info?.needCertificate ?? [])
</script>

{#if computer.gone}
  <p class="warning" role="alert"><strong>rustydeck isn't running.</strong> Open rustydeck.exe again. This window then continues by itself.</p>
{/if}
{#each [...(info?.problems ?? []), ...(computer.problem ? [computer.problem] : [])] as text (text)}
  <p class="warning" role="alert">{text}</p>
{/each}
{#if info?.publicNetworks.length}
  <div class="warning" role="alert">
    <strong>Windows is blocking the iPad on “{info.publicNetworks.join('”, “')}”</strong>
    <p>Windows treats this network as public. If this is your home network:</p>
    <ol>
      <li>Press <b>Start</b> and open <b>Settings</b>.</li>
      <li>Click <b>Network &amp; internet</b>, then <b>Ethernet</b> (or <b>Wi-Fi</b>, then your network's properties).</li>
      <li>Under <b>Network profile type</b>, choose <b>Private network</b>.</li>
    </ol>
  </div>
{/if}
{#if old.length && !computer.adding}
  <div class="warning" role="alert">
    <strong>{old.map((d) => d.name).join(', ')} may need the new certificate</strong>
    <p>rustydeck made a new one, because the old one was about to expire or this PC was renamed. If the deck doesn't open any more, press <b>Add an iPad</b> and do step 1.</p>
  </div>
{/if}

<style>
  .warning { margin: 12px 20px 0; padding: 10px 14px; border: 1px solid var(--coral); border-radius: 8px; background: var(--raised); line-height: 1.45; }
  ol { padding-left: 20px; }
</style>
