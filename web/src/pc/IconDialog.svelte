<script lang="ts">
  // What is on a tile: an icon, an emoji, the icon of a program, or the owner's own picture.
  import Dialog from '../deck/Dialog.svelte'
  import { choices } from '../deck/icons.ts'
  import Icon from '../deck/Icon.svelte'
  import { entries, loadLibrary } from '../deck/library.svelte.ts'
  import { forTile, shrink } from './pictures.ts'
  import ProgramPicker from './ProgramPicker.svelte'
  import type { Tools } from '../deck/tools.svelte.ts'

  interface Props {
    icon: string
    /** Without these, there are only icons and emoji */
    tools?: Tools
    /** A page has no picture of its own in the bar */
    pictures?: boolean
    choose: (icon: string) => void
    choosePicture?: (id: string) => void
    close: () => void
  }
  const { icon, tools, pictures = true, choose, choosePicture, close }: Props = $props()

  loadLibrary()
  const MOST = 240
  const emoji = ['🎮', '🎧', '🎬', '🎵', '🔥', '⭐', '❤️', '☕', '🍕', '🚀', '💡', '📷', '📁', '📝', '📅', '📌', '💬', '📞', '🔔', '🔒', '🛒', '🏠', '🎲', '🏆', '⚽', '🚗', '✈️', '🌙', '☀️', '🌈', '🐱', '🐶']
  const tabs = $derived(['Icons', 'Emoji', ...(tools && pictures && choosePicture ? ['Own picture', 'Programs'] : [])])
  let tab = $state('Icons')
  let search = $state('')
  let typed = $state('')
  let busy = $state(false)
  let problem = $state('')

  const found = $derived.by(() => {
    const words = search.toLowerCase().split(/\s+/).filter(Boolean)
    if (!words.length) return [...choices, ...entries().map((e) => e.name).filter((n) => !choices.includes(n))]
    const fits = entries().filter((e) => words.every((w) => e.words.includes(w)))
    // Those with the word in their name first
    return fits.sort((a, b) => Number(b.name.includes(words[0]!)) - Number(a.name.includes(words[0]!))).map((e) => e.name)
  })

  /** Only the first one, and nothing that is an icon's name. */
  const firstLetter = (text: string) => [...new Intl.Segmenter().segment(text.trim())][0]?.segment ?? ''

  async function take(get: () => Promise<Blob>) {
    busy = true
    problem = ''
    try {
      choosePicture!(await tools!.addPicture(await shrink(await get(), forTile)))
      close()
    } catch (e) {
      problem = (e as Error).message
    }
    busy = false
  }
  function pick(name: string) {
    choose(name)
    close()
  }
</script>

<Dialog title="Choose an icon" {close} large>
  <div class="chips" role="group" aria-label="Kind of picture">
    {#each tabs as name (name)}
      <button type="button" class="chip" aria-pressed={tab === name} onclick={() => (tab = name)}>{name}</button>
    {/each}
  </div>
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
  {#if tab === 'Icons'}
    <input class="field" type="search" placeholder="Search, such as music, mail or arrow" aria-label="Search icons" autocomplete="off" bind:value={search} />
    <div class="icons">
      {#each found.slice(0, MOST) as name (name)}
        <button type="button" aria-label={name.replaceAll('-', ' ')} aria-pressed={icon === name} onclick={() => pick(name)}><Icon {name} /></button>
      {:else}
        <p class="soft">{entries().length ? 'Nothing found. Try another word in English.' : 'One moment…'}</p>
      {/each}
    </div>
    {#if found.length > MOST}<p class="soft">There are {found.length - MOST} more. Search to find them.</p>{/if}
  {:else if tab === 'Emoji'}
    <form
      class="typed"
      onsubmit={(e) => {
        e.preventDefault()
        if (firstLetter(typed)) pick(firstLetter(typed))
      }}
    >
      <input class="field" aria-label="Any emoji" placeholder="Type any emoji with the keyboard" autocomplete="off" bind:value={typed} />
      <button type="submit" class="chip" disabled={!firstLetter(typed)}>Use {firstLetter(typed)}</button>
    </form>
    <div class="icons">
      {#each emoji as name (name)}<button type="button" aria-label={name} aria-pressed={icon === name} onclick={() => pick(name)}>{name}</button>{/each}
    </div>
  {:else if tab === 'Own picture'}
    <p>Any photo or picture. It is made smaller, and kept on your PC.</p>
    <label class="chip own">
      <Icon name="image" />{busy ? 'One moment…' : 'Choose a picture'}
      <input
        type="file"
        accept="image/*"
        aria-label="Choose a picture"
        disabled={busy}
        onchange={(e) => {
          const file = e.currentTarget.files?.[0]
          e.currentTarget.value = ''
          if (file) void take(async () => file)
        }}
      />
    </label>
    <p class="soft">Afterwards, choose “Picture” under Background if it should fill the whole tile.</p>
  {:else if tools}
    <ProgramPicker {tools} choose={(p) => take(() => tools.programPicture(p.id))} />
  {/if}
  {#snippet buttons()}<button type="button" onclick={close}>Cancel</button>{/snippet}
</Dialog>

<style>
  .chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; }
  .icons { display: grid; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); gap: 4px; margin: 14px 0; }
  .icons button { display: grid; place-items: center; height: 44px; border-radius: var(--round-small); font-size: 24px; }
  .icons button:hover { background: var(--hover); }
  .icons button[aria-pressed='true'] { box-shadow: inset 0 0 0 2px var(--ink); }
  .icons p { grid-column: 1 / -1; }
  .typed { display: flex; gap: 10px; }
  .own { position: relative; display: inline-flex; margin-bottom: 12px; }
  .own input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; }
  .problem { color: var(--danger); }
</style>
