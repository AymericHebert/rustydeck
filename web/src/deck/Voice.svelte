<script lang="ts">
  // Strip: who is in the voice call and who talks, with the keys for it. It looks at its own size, and shows what fits.
  import { onMount } from 'svelte'
  import Control from './Control.svelte'
  import type { Deck } from './deck.svelte.ts'
  import Dialog from './Dialog.svelte'
  import Icon from './Icon.svelte'
  import { touch } from './touch.ts'
  import { colour, initial, loudest, type Person, type Wish, words } from './voice.ts'

  const { deck }: { deck: Deck } = $props()
  const pc = $derived(deck.pc)
  const voice = $derived(pc.voice)
  const call = $derived(voice?.call)
  const people = $derived(call?.people ?? [])
  const others = $derived(people.filter((p) => !p.me))

  let width = $state(0)
  let height = $state(0)
  let room = $state(0)
  let below = $state(0)
  const look = $derived(height >= 250 ? 'tall' : width >= 700 ? 'strip' : 'small')
  const most = $derived.by(() => {
    if (look === 'small') return Math.max(1, Math.floor((room - 50) / 43) + 1)
    return Math.max(1, Math.floor((room + 8) / 84)) * (look === 'tall' ? Math.max(1, Math.floor((below + 10) / 108)) : 1)
  })
  const shown = $derived(people.length > most ? people.slice(0, most - 1) : people)
  const hidden = $derived(people.slice(shown.length))

  let now = $state(Date.now())
  onMount(() => {
    const timer = setInterval(() => (now = Date.now()), 5000)
    return () => clearInterval(timer)
  })
  const [title, more] = $derived(voice ? words(voice, now) : ['', ''])

  /** Whose loudness is being changed: one person's, or everybody's */
  let asked = $state<string | null>(null)
  const loud = $derived(asked === null ? [] : others.filter((p) => asked === '' || p.id === asked))
  const close = () => (asked = null)
  $effect(() => void (asked !== null && !loud.length && close()))
  function beside(e: MouseEvent) {
    if (!(e.target instanceof HTMLDialogElement)) return
    const { left, right, top, bottom } = e.target.getBoundingClientRect()
    if (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom) close()
  }

  let joining = $state(false)
  async function wish(wish: Wish) {
    const how = await pc.wish?.(wish)
    if (how && !how.ok) deck.say(how.more ?? `${how.reason ?? 'It failed'}.`)
  }
  async function join() {
    if (joining) return
    joining = true
    await wish({ do: 'join' })
    joining = false
  }
</script>

{#snippet face(p: Person)}
  {const picture = $derived(p.face ? pc.tools?.face(p.face) : undefined)}
  <span class={['face', { talking: p.talking }]} data-tone={colour(p)}>
    {#if picture}<img src={picture} alt="" />{:else}{initial(p)}{/if}
    {#if p.deaf}<i class="deaf"><Icon name="headphones" /></i>{:else if p.muted}<i><Icon name="microphone-slash" /></i>{/if}
  </span>
{/snippet}
{#snippet named(p: Person)}
  {@render face(p)}<span class="one-line">{p.me ? 'You' : p.name}</span>{#if p.live}<em>Live</em>{/if}
{/snippet}
{#snippet heading()}<div class="title"><strong class="one-line">{title}</strong><span class="soft one-line">{more}</span></div>{/snippet}
{#snippet key(name: string, icon: string, tap: () => void, kind = '', on?: boolean)}
  <button type="button" class={['key', kind]} aria-label={name} aria-pressed={on} {@attach touch(() => ({ tap }))}><Icon name={icon} />{#if kind === 'join'}<span>{joining ? 'Joining…' : name}</span>{/if}</button>
{/snippet}
{#snippet keys()}
  {#if voice?.call}
    <div class="keys">
      {@render key('Mute', voice.muted ? 'microphone-slash' : 'microphone', () => void wish({ do: 'mute', on: !voice.muted }), '', voice.muted)}
      {#if look !== 'small' || width >= 440}
        {@render key('Deafen', 'headphones', () => void wish({ do: 'deafen', on: !voice.deaf }), voice.deaf ? 'deaf' : '', voice.deaf)}
        {@render key('Leave', 'phone-disconnect', () => void wish({ do: 'leave' }), 'leave')}
      {/if}
    </div>
  {:else if voice?.state === 'ready' && voice.last}
    <div class="keys">{@render key('Join', 'sign-in', () => void join(), 'join')}</div>
  {/if}
{/snippet}

<div class={['voice', { quiet: !call }]} data-look={look} bind:clientWidth={width} bind:clientHeight={height}>
  {#if look !== 'small'}{@render heading()}{/if}
  <div class="people" bind:clientWidth={room} bind:clientHeight={below}>
    {#if look === 'small' && others.length}
      <!-- Too close together for a finger, so they all open the same -->
      <button type="button" class="stack" aria-label="How loud everybody is" {@attach touch(() => ({ tap: () => (asked = '') }))}>
        {#each shown as p (p.id)}{@render face(p)}{/each}
        {#if hidden.length}<span class={['face', 'rest', { talking: hidden.some((p) => p.talking) }]}>+{hidden.length}</span>{/if}
        {#if people.some((p) => p.live)}<em>Live</em>{/if}
      </button>
    {:else if look === 'small'}
      <div class="stack">{#each shown as p (p.id)}{@render face(p)}{/each}{#if people.some((p) => p.live)}<em>Live</em>{/if}</div>
    {:else}
      {#each shown as p (p.id)}
        {#if p.me}<div class="person">{@render named(p)}</div>{:else}
          <button type="button" class="person" aria-label="How loud {p.name} is" {@attach touch(() => ({ tap: () => (asked = p.id) }))}>{@render named(p)}</button>
        {/if}
      {/each}
      {#if hidden.length}
        <button type="button" class="person" aria-label="How loud everybody is" {@attach touch(() => ({ tap: () => (asked = '') }))}>
          <span class={['face', 'rest', { talking: hidden.some((p) => p.talking) }]}>+{hidden.length}</span><span class="one-line">more</span>{#if hidden.some((p) => p.live)}<em>Live</em>{/if}
        </button>
      {/if}
    {/if}
  </div>
  {#if look === 'small'}<div class="foot">{@render heading()}{@render keys()}</div>{:else}{@render keys()}{/if}
</div>

{#if loud.length}
  {const one = $derived(asked ? loud[0] : undefined)}
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div data-keeps-finger onclick={beside}>
    <Dialog title={one ? `How loud ${one.name} is` : 'How loud everybody is'} {close}>
      <p class="soft">Only for you. 100 is normal.</p>
      <ul>
        {#each loud as p (p.id)}
          {const volume = $derived(pc.loudness?.(p) ?? p.volume)}
          <li>
            {@render face(p)}
            {#if !one}<span class="one-line">{p.name}</span>{/if}
            <Control class="across" label={p.name} value={volume / loudest} text={String(volume)} axis="sideways" set={(v) => pc.setLoudness?.(p, Math.round(v * loudest))}><i class="line" data-track></i></Control>
            <span class="number">{volume}</span>
          </li>
        {/each}
      </ul>
      {#snippet buttons()}
        {#if one}<button type="button" class="first" onclick={() => pc.setLoudness?.(one, 100)}>Back to 100</button>{/if}
        <button type="button" class="main" onclick={close}>Done</button>
      {/snippet}
    </Dialog>
  </div>
{/if}

<style>
  .voice { position: absolute; inset: 0; display: grid; }
  .title { display: grid; min-width: 0; }
  .title strong { font-size: var(--text-title); font-weight: 600; line-height: 1.2; }
  .people { min-width: 0; min-height: 0; }

  .face { --size: 64px; position: relative; flex: none; display: grid; place-items: center; width: var(--size); height: var(--size); border-radius: 50%; background: color-mix(in srgb, var(--tone) 24%, light-dark(#fff, #26262c)); color: var(--tone); font-size: calc(var(--size) * 0.44); font-weight: 600; line-height: 1; transition: box-shadow 0.15s; }
  .face img { width: 100%; height: 100%; border-radius: 50%; object-fit: cover; }
  .face.talking { box-shadow: 0 0 0 4px var(--green); }
  .face.rest { background: light-dark(#fff, #26262c); color: var(--ink); font-size: calc(var(--size) * 0.34); }
  .face i { position: absolute; right: -5px; bottom: -5px; display: grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: light-dark(#fff, #26262c); color: var(--danger); font-size: 18px; }
  /* There is no icon for it: headphones with a line through them */
  .deaf::after { content: ''; position: absolute; left: 50%; top: 50%; width: 0.1em; min-width: 2px; height: 1.15em; border-radius: 2px; background: currentColor; translate: -50% -50%; rotate: -42deg; }
  em { padding: 2px 9px; border-radius: 9px; background: var(--danger); color: var(--ink-inverse); font-size: 14px; font-style: normal; font-weight: 700; line-height: 1.25; }

  .keys { display: flex; gap: 10px; }
  .key { position: relative; display: flex; align-items: center; justify-content: center; gap: 10px; height: 60px; min-width: 60px; border-radius: 30px; background: var(--field); font-size: 30px; transition: background-color 0.2s, scale var(--time-move) var(--spring); }
  .key:active { scale: 0.93; transition-duration: var(--time-press); }
  .key[aria-pressed='true'] { background: var(--pink); color: var(--ink-inverse); }
  .leave { color: var(--danger); }
  .join { padding: 0 26px 0 20px; background: var(--ink); color: var(--ink-inverse); }
  .join span { font-size: var(--text); font-weight: 600; }

  .person { position: relative; display: grid; justify-items: center; align-content: start; gap: 9px; width: 76px; font: inherit; color: inherit; }
  .person > .one-line { max-width: 100%; }
  .person em { position: absolute; top: -9px; right: -7px; }

  [data-look='strip'] { grid-template-columns: minmax(0, 220px) 1fr auto; align-items: center; gap: 24px; padding: 0 26px; }
  /* Nobody to show, so the words may have their place */
  [data-look='strip'].quiet { grid-template-columns: 1fr 0 auto; }
  [data-look='strip'] .people { display: flex; justify-content: space-evenly; gap: 8px; }

  [data-look='tall'] { grid-template-rows: auto 1fr auto; gap: 20px; padding: 20px; }
  [data-look='tall'] .people { display: flex; flex-wrap: wrap; align-content: start; gap: 10px 8px; padding-top: 6px; }
  [data-look='tall'] .key { flex: 1; }

  [data-look='small'] { align-content: space-between; grid-template-columns: minmax(0, 1fr); padding: 15px 16px 14px var(--inset); }
  .stack { display: flex; align-items: center; max-width: 100%; min-height: 50px; }
  .stack .face { --size: 50px; margin-right: -7px; outline: 3px solid light-dark(#eef1f5, #3a414c); }
  .stack .face i { right: -2px; bottom: -3px; width: 22px; height: 22px; font-size: 14px; }
  .stack .talking { z-index: 1; }
  .stack em { z-index: 1; margin-left: 14px; }
  .foot { display: flex; align-items: center; gap: 12px; }
  .foot .title { flex: 1; }
  .foot .title strong { font-size: 18px; }
  .foot .title span { font-size: 15px; }
  [data-look='small'] .key { height: 52px; min-width: 52px; font-size: 27px; }
  [data-look='small'] .join { padding: 0 18px 0 14px; }

  ul { display: grid; gap: 14px; margin: 0; padding: 6px 4px; list-style: none; }
  li { display: flex; align-items: center; gap: 16px; font-size: var(--text); }
  li .face { --size: 50px; }
  /* The list scrolls, and would take the finger from the slider */
  li :global(.across) { touch-action: none; }
  li > .one-line { flex: none; width: 104px; }
</style>
