<script lang="ts">
  // Three concepts for a voice call, and a small size for each.
  import Control from '../deck/Control.svelte'
  import { percent } from '../deck/format.ts'
  import Pic from './Pic.svelte'
  import { type Person, voice } from './voice.svelte.ts'

  const { look }: { look: string } = $props()
  let open = $state<string | null>('mira')
  const time = $derived(`${Math.floor(voice.seconds / 60)} min`)
</script>

{#snippet face(p: Person)}
  <span class={['v-face', { talking: p.talking && voice.joined }]} data-tone={p.tone}>
    <Pic name={p.icon} />
    {#if p.deaf || p.muted}<i>{@render off(p)}</i>{/if}
  </span>
{/snippet}
{#snippet off(p: Person)}{#if p.deaf}<span class="v-deaf"><Pic name="headphones" /></span>{:else if p.muted}<Pic name="microphone-slash" />{/if}{/snippet}
{#snippet title()}
  <div class="v-title"><strong class="one-line">{voice.joined ? voice.channel : 'Not in a call'}</strong><span class="soft one-line">{voice.joined ? `${voice.server} · ${time}` : `${voice.others.length} in ${voice.channel}`}</span></div>
{/snippet}
{#snippet keys(words = false)}
  <div class={['v-keys', { words }]}>
    {#if voice.joined}
      <button type="button" aria-label="Mute" aria-pressed={voice.muted || voice.deaf} onclick={() => voice.mute()}><Pic name={voice.muted || voice.deaf ? 'microphone-slash' : 'microphone'} />{#if words}<span>{voice.muted || voice.deaf ? 'Muted' : 'Mute'}</span>{/if}</button>
      <button type="button" aria-label="Deafen" aria-pressed={voice.deaf} onclick={() => (voice.deaf = !voice.deaf)}><span class={['v-ears', { 'v-deaf': voice.deaf }]}><Pic name="headphones" /></span>{#if words}<span>{voice.deaf ? 'Deafened' : 'Deafen'}</span>{/if}</button>
      <button type="button" class="leave" aria-label="Leave" onclick={() => (voice.joined = false)}><Pic name="phone-disconnect" />{#if words}<span>Leave</span>{/if}</button>
    {:else}
      <button type="button" class="join" onclick={() => { voice.joined = true; voice.seconds = 0 }}><Pic name="sign-in" /><span>Join</span></button>
    {/if}
  </div>
{/snippet}
{#snippet live()}<em class="v-live">Live</em>{/snippet}

{#if look === 'strip'}
  <div class="v-strip">
    {@render title()}
    <div class="v-row">
      {#each voice.people as p (p.id)}<div>{@render face(p)}<span class="one-line">{p.name}</span>{#if p.live}{@render live()}{/if}</div>{/each}
    </div>
    {@render keys()}
  </div>
{:else if look === 'small'}
  <div class="v-small">
    <div class="v-stack">{#each voice.people as p (p.id)}{@render face(p)}{/each}</div>
    <div class="v-foot">{@render title()}{@render keys()}</div>
  </div>
{:else if look === 'square'}
  <div class="v-square">
    {@render title()}
    <div class="v-stack">{#each voice.people as p (p.id)}{@render face(p)}{/each}</div>
    {@render keys()}
  </div>
{:else if look === 'list'}
  <div class="v-list">
    {@render title()}
    <ul>
      {#each voice.people as p (p.id)}
        {const person = $derived(voice.others.find((o) => o.id === p.id))}
        <li class={{ open: open === p.id && person }}>
          <button type="button" aria-expanded={person ? open === p.id : undefined} onclick={() => (open = open === p.id ? null : p.id)}>
            {@render face(p)}
            <span class="one-line">{p.name}{#if p.live}<small class="soft">{p.live}</small>{/if}</span>
            {#if p.live}{@render live()}{/if}
          </button>
          {#if open === p.id && person}
            <div class="v-volume">
              <Pic name="speaker-low" />
              <Control class="across" label="How loud {p.name} is" value={person.volume} axis="sideways" set={(v) => (person.volume = v)}><i class="groove" data-track></i></Control>
              <span class="number">{percent(person.volume)}</span>
            </div>
          {/if}
        </li>
      {/each}
    </ul>
    {@render keys()}
  </div>
{:else if look === 'stage'}
  <div class="v-stage">
    {@render title()}
    <div class="v-cards">
      {#each voice.people.toSorted((a, b) => +!!b.live - +!!a.live) as p (p.id)}
        <div class={['v-card', { talking: p.talking && voice.joined, big: p.live }]} data-tone={p.tone}>
          {@render face({ ...p, muted: false, deaf: false })}
          <div class="v-name">{@render off(p)}<b class="one-line">{p.name}</b>{#if p.live}{@render live()}{/if}</div>
          {#if p.live}<span class="soft one-line">{p.live}</span><button type="button"><Pic name="arrow-square-out" />Open on the PC</button>{/if}
        </div>
      {/each}
    </div>
    {@render keys(true)}
  </div>
{:else}
  <div class="v-now">
    {#each voice.live as p (p.id)}{@render face(p)}<div class="v-title"><strong class="one-line">{p.name}</strong><span class="soft one-line">{p.live}</span></div>{@render live()}{/each}
  </div>
{/if}
