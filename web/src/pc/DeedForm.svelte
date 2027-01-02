<script lang="ts">
  // Chooses what a tile does, or one step of a macro.
  import { type Content, type Deed, deedOf, deeds, joinKeys, keyGroups, menu, modifiers, splitKeys, suggest, systems } from '../deck/actions.ts'
  import DeedForm from './DeedForm.svelte'
  import Icon from '../deck/Icon.svelte'
  import ProgramPicker from './ProgramPicker.svelte'
  import type { Program, Tools } from '../deck/tools.svelte.ts'

  interface Props {
    tools: Tools
    kinds: Deed[]
    value?: Content
    start?: Deed
    /** One step of a macro, which can't turn the PC off */
    step?: boolean
    /** Nothing while something is still missing */
    change: (content: Content | undefined, program?: Program) => void
  }
  const { tools, kinds, value, start, step = false, change }: Props = $props()

  /** What is in the form now. The owner may look at another kind and come back. */
  // svelte-ignore state_referenced_locally
  const first = value
  const was = <D extends Content['do']>(what: D) => (first?.do === what ? (first as Extract<Content, { do: D }>) : undefined)
  const firstDeed = first && deedOf(first)

  // svelte-ignore state_referenced_locally
  let deed = $state(firstDeed ?? start)

  let program = $state.raw<Program | null>(null)
  let goTo = $state(first?.do === 'switch')
  const before = first && firstDeed === 'program' ? first : undefined
  const chosen = $derived(program?.id ?? (before?.do === 'switch' ? before.open : before?.do === 'open' ? before.target : '')?.replace(menu, ''))

  let website = $state(firstDeed === 'website' ? was('open')!.target : '')
  let file = $state(firstDeed === 'file' ? was('open')!.target : '')
  let extra = $state(was('open')?.arguments ?? '')
  const shortcut = splitKeys(was('keys')?.keys ?? '')
  let held = $state<string[]>(shortcut.held)
  let key = $state(shortcut.key)
  let text = $state(was('text')?.text ?? '')
  let what = $state(was('system')?.what ?? '')
  let seconds = $state((was('wait')?.ms ?? 500) / 1000)
  let steps = $state<{ id: number; content?: Content; kind: Deed }[]>((was('macro')?.steps ?? []).map((content, id) => ({ id, content, kind: deedOf(content) })))
  let open = $state<number | null>(null)
  let adding = $state(false)
  let nextStep = 1000

  const address = (typed: string) => {
    const at = typed.trim()
    return !at || /^https?:\/\//i.test(at) ? at : `https://${at}`
  }

  function content(): Content | undefined {
    switch (deed) {
      case 'program': {
        if (!program) {
          if (before?.do !== 'switch') return before
          return goTo ? before : before.open ? { do: 'open', target: before.open } : before
        }
        const target = menu + program.id
        return goTo && program.file ? { do: 'switch', program: program.file, open: target } : { do: 'open', target }
      }
      case 'website': return address(website) ? { do: 'open', target: address(website) } : undefined
      case 'file': return file.trim() ? { do: 'open', target: file.trim(), ...(extra.trim() && { arguments: extra.trim() }) } : undefined
      case 'keys': return held.length || key ? { do: 'keys', keys: joinKeys(held, key) } : undefined
      case 'text': return text.trim() ? { do: 'text', text } : undefined
      case 'system': return what ? { do: 'system', what } : undefined
      case 'wait': return seconds > 0 ? { do: 'wait', ms: Math.round(seconds * 1000) } : undefined
      case 'macro': {
        const all = $state.snapshot(steps).map((s) => s.content)
        return all.length && all.every((c) => c !== undefined) ? { do: 'macro', steps: all as Content[] } : undefined
      }
      default: return undefined
    }
  }
  $effect(() => change(content(), deed === 'program' ? (program ?? undefined) : undefined))

  // ---- questions on the PC

  let asking = $state<'keys' | 'file' | 'folder' | null>(null)
  let problem = $state('')
  async function ask(for_: 'keys' | 'file' | 'folder') {
    asking = for_
    problem = ''
    try {
      const answer = await (for_ === 'keys' ? tools.recordShortcut() : tools.choose(for_ === 'folder'))
      if (answer && for_ === 'keys') ({ held, key } = splitKeys(answer) as { held: string[]; key: string })
      else if (answer) file = answer
    } catch (e) {
      problem = (e as Error).message
    }
    asking = null
  }

  const places = [['Downloads', 'shell:Downloads'], ['Documents', 'shell:Personal'], ['Desktop', 'shell:Desktop'], ['Pictures', 'shell:My Pictures'], ['Music', 'shell:My Music'], ['Videos', 'shell:My Video']] as const
  const known = $derived(!key || keyGroups.some(([, all]) => all.includes(key)))

  // ---- steps of a macro

  const stepKinds: Deed[] = ['program', 'website', 'file', 'keys', 'text', 'system', 'wait']
  function addStep(kind: Deed) {
    const id = nextStep++
    steps.push({ id, kind })
    open = id
    adding = false
  }
  function moveStep(at: number, by: number) {
    steps.splice(at + by, 0, ...steps.splice(at, 1))
  }
</script>

<div class="form">
  {#if kinds.length > 1}
    <div class="kinds" role="group" aria-label="What it does">
      {#each kinds as kind (kind)}
        <button type="button" class="chip" aria-pressed={deed === kind} onclick={() => (deed = kind)}><Icon name={deeds[kind].icon} />{deeds[kind].name}</button>
      {/each}
    </div>
  {/if}

  {#if deed === 'program'}
    {#if program?.file || before?.do === 'switch'}
      <label class="line"><input type="checkbox" bind:checked={goTo} /><span>If it is open already, go to its window</span></label>
    {/if}
    {#if before && !program}<p class="soft">Now: {suggest(before).label}. Choose another one, or keep it.</p>{/if}
    <ProgramPicker {tools} {chosen} choose={(p) => (program = p)} />
  {:else if deed === 'website'}
    <label class="stack">Address<input class="field" type="url" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="example.com" bind:value={website} /></label>
  {:else if deed === 'file'}
    <div class="chips">
      {#each places as [name, target] (target)}
        <button type="button" class="chip" aria-pressed={file === target} onclick={() => (file = target)}>{name}</button>
      {/each}
    </div>
    <div class="chips">
      <button type="button" class="chip" disabled={asking !== null} onclick={() => ask('file')}><Icon name="file" />Choose a file on the PC</button>
      <button type="button" class="chip" disabled={asking !== null} onclick={() => ask('folder')}><Icon name="folder-open" />Choose a folder on the PC</button>
    </div>
    {#if asking}<p role="status">Choose it in the window that is now on the PC.</p>{/if}
    <label class="stack">Or where it is<input class="field" autocapitalize="off" autocomplete="off" spellcheck="false" placeholder="C:\Games\game.exe" bind:value={file} /></label>
    <label class="stack">Extra for a program <span class="soft">(most need nothing here)</span><input class="field" autocapitalize="off" autocomplete="off" spellcheck="false" bind:value={extra} /></label>
  {:else if deed === 'keys'}
    <div class="chips" role="group" aria-label="Hold down">
      {#each modifiers as m (m)}
        <button type="button" class="chip key" aria-pressed={held.includes(m)} onclick={() => (held = held.includes(m) ? held.filter((h) => h !== m) : [...held, m])}>{m}</button>
      {/each}
      <select class="field" aria-label="Key" bind:value={key}>
        <option value="">Choose a key</option>
        {#if !known}<option value={key}>{key}</option>{/if}
        {#each keyGroups as [name, all] (name)}
          <optgroup label={name}>{#each all as k (k)}<option value={k}>{k}</option>{/each}</optgroup>
        {/each}
      </select>
    </div>
    <p class="shortcut" role="status">{joinKeys(held, key) || 'Nothing yet'}</p>
    <button type="button" class="chip" disabled={asking !== null} onclick={() => ask('keys')}><Icon name="record" />{asking ? 'Press it on the PC now…' : 'Record it on the PC'}</button>
    <p class="soft">Recording opens a small window on the PC. Press the shortcut there. Windows keeps those with the Windows key for itself, so choose Win here instead.</p>
  {:else if deed === 'text'}
    <label class="stack">Text<textarea class="field" rows="5" maxlength="4000" bind:value={text}></textarea></label>
    <p class="soft">It is typed into the window in front. Don't use this for passwords: the PC saves the text so that anyone who can open your files can read it.</p>
  {:else if deed === 'system'}
    <div class="chips">
      {#each systems.filter((s) => !step || !['restart', 'shut-down'].includes(s.what)) as s (s.what)}
        <button type="button" class="chip" aria-pressed={what === s.what} onclick={() => (what = s.what)}><Icon name={s.icon} />{s.name}</button>
      {/each}
    </div>
  {:else if deed === 'wait'}
    <label class="stack">Seconds<input class="field" type="number" inputmode="decimal" min="0.1" max="60" step="0.1" bind:value={seconds} /></label>
  {:else if deed === 'macro'}
    <ol class="steps">
      {#each steps as one, n (one.id)}
        <li>
          <div class="step">
            <button type="button" class="summary" aria-expanded={open === one.id} onclick={() => (open = open === one.id ? null : one.id)}>
              <b>{n + 1}</b><Icon name={deeds[one.kind].icon} />
              <span>{one.content ? suggest(one.content).name : 'Not finished'}</span>
            </button>
            <button type="button" aria-label="Move step {n + 1} up" disabled={n === 0} onclick={() => moveStep(n, -1)}><Icon name="caret-up" /></button>
            <button type="button" aria-label="Move step {n + 1} down" disabled={n === steps.length - 1} onclick={() => moveStep(n, 1)}><Icon name="caret-down" /></button>
            <button type="button" aria-label="Remove step {n + 1}" onclick={() => steps.splice(n, 1)}><Icon name="x" /></button>
          </div>
          {#if open === one.id}
            <div class="inner">
              <DeedForm {tools} step kinds={[one.kind]} start={one.kind} value={one.content && ($state.snapshot(one.content) as Content)} change={(c) => (one.content = c)} />
            </div>
          {/if}
        </li>
      {/each}
    </ol>
    {#if adding || !steps.length}
      <p>{steps.length ? 'What comes next?' : 'What comes first?'}</p>
      <div class="chips">
        {#each stepKinds as kind (kind)}<button type="button" class="chip" onclick={() => addStep(kind)}><Icon name={deeds[kind].icon} />{deeds[kind].name}</button>{/each}
      </div>
    {:else if steps.length < 50}
      <button type="button" class="chip" onclick={() => (adding = true)}><Icon name="plus" />Add a step</button>
    {/if}
    <p class="soft">After opening a program, add a wait of a second or two, so that its window is ready.</p>
  {/if}
  {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
</div>

<style>
  .form { display: grid; gap: 14px; justify-items: stretch; align-content: start; }
  .kinds, .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .kinds { padding-bottom: 14px; border-bottom: 1px solid var(--track); }
  .stack { display: grid; gap: 6px; }
  .line { display: flex; align-items: center; gap: 12px; min-height: var(--finger); }
  .line input { width: 16px; height: 16px; accent-color: var(--ink); }
  .form > .chip { justify-self: start; }
  .form .chips select { width: auto; flex: 0 1 200px; }
  .shortcut { font-size: var(--text-title); }
  .steps { display: grid; gap: 8px; padding: 0; list-style: none; }
  .step { display: flex; align-items: center; gap: 4px; border: 1px solid var(--line); border-radius: var(--round-small); background: var(--control); }
  .step button { display: grid; place-items: center; min-width: var(--finger); min-height: 38px; font-size: 16px; }
  .step .summary { flex: 1; display: flex; align-items: center; gap: 12px; min-width: 0; padding: 0 14px; font-size: inherit; text-align: left; }
  .summary :global(.icon) { font-size: 18px; }
  .summary span:last-child { min-width: 0; overflow-wrap: anywhere; }
  .inner { margin: 10px 0 14px; padding-left: 14px; border-left: 3px solid var(--track); }
  .problem { color: var(--danger); }
</style>
