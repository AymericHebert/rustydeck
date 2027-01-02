<script lang="ts">
  // Adds and removes iPads.
  import type { Computer } from './computer.svelte.ts'

  const { computer }: { computer: Computer } = $props()
  const info = $derived(computer.info)
  let removing = $state('')

  const svg = (code: string) => `data:image/svg+xml;utf8,${encodeURIComponent(code)}`
  const time = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
  const when = (s: number) => new Date(s * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })
</script>

{#if info && computer.adding}
  <section class="group adding">
    {#if computer.added}
      <h2 role="status">{computer.added.name} is paired</h2>
      <p>Follow the steps on it, to put rustydeck on its Home Screen.</p>
      <p><button type="button" class="push main" onclick={() => computer.stopAdding()}>Done</button></p>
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
            <p><button type="button" class="push main" onclick={() => computer.add()}>Make a new code</button></p>
          {:else if !info.pair && info.problems.length}
            <p>This doesn't work yet. The message above says why.</p>
          {:else}
            <p>The code has expired.</p>
            <p><button type="button" class="push main" onclick={() => computer.add()}>Make a new code</button></p>
          {/if}
        </div>
      </div>
      <p class="end"><button type="button" class="push" onclick={() => computer.stopAdding()}>Cancel</button></p>
    {/if}
  </section>
{/if}

{#if info && (info.devices.length || !computer.adding)}
  <section class="group">
    {#if info.devices.length}
      <table>
        <thead><tr><th>Name</th><th>State</th><th></th></tr></thead>
        <tbody>
          {#each info.devices as d (d.id)}
            <tr class="device">
              <td>{d.name}</td>
              <td>{#if d.connected}<i class="dot"></i> Connected{:else}<span class="soft">Last here {when(d.lastSeen)}</span>{/if}</td>
              <td>
                {#if removing === d.id}
                  <span class="soft">It will have to pair again.</span>
                  <button type="button" class="push" onclick={() => (removing = '')}>Cancel</button>
                  <button type="button" class="push danger" onclick={() => computer.remove(d.id).then(() => (removing = ''))}>Remove {d.name}</button>
                {:else}
                  <button type="button" class="push" onclick={() => (removing = d.id)}>Remove</button>
                {/if}
              </td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p>No iPad is paired yet. Press <b>Add an iPad</b> on the left.</p>
    {/if}
  </section>
  <p class="soft">An iPad can use the deck, but never change it. That happens only in this window, on this PC.</p>
{/if}

<style>
  .steps { display: grid; grid-template-columns: 1fr 1fr; gap: 32px; }
  .steps > div { display: grid; gap: 10px; align-content: start; }
  .adding { display: grid; gap: 12px; }
  .qr { width: 220px; height: 220px; border-radius: 8px; background: #fff; }
  .digits { font-size: 34px; font-weight: 600; line-height: 1.2; letter-spacing: 0.14em; font-variant-numeric: tabular-nums; -webkit-user-select: text; user-select: text; }
  code { overflow-wrap: anywhere; -webkit-user-select: text; user-select: text; }
  .end { text-align: right; }
  table { width: 100%; border-collapse: collapse; }
  th { padding: 0 8px 8px; color: var(--soft); font-size: var(--text-small); font-weight: 500; text-align: left; }
  td { height: 44px; padding: 0 8px; border-top: 1px solid var(--line); }
  td:last-child { text-align: right; }
</style>
