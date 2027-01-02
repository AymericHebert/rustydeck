<script lang="ts">
  // What one gesture of a tile does.
  import type { Content, Deed } from '../deck/actions.ts'
  import DeedForm from './DeedForm.svelte'
  import Dialog from '../deck/Dialog.svelte'
  import type { Program, Tools } from '../deck/tools.svelte.ts'

  interface Props {
    title: string
    tools: Tools
    value?: Content
    /** Only this kind of action, for a new tile */
    only?: Deed
    done: (content: Content, program?: Program) => void | Promise<void>
    /** Offered if there is something to remove */
    remove?: () => void
    close: () => void
  }
  const { title, tools, value, only, done, remove, close }: Props = $props()

  const all: Deed[] = ['program', 'website', 'file', 'keys', 'text', 'system', 'macro']
  let made = $state.raw<{ content: Content; program?: Program } | null>(null)
  let busy = $state(false)
  let problem = $state('')

  async function finish() {
    if (!made) return
    busy = true
    problem = ''
    try {
      await tools.check(made.content)
      await done(made.content, made.program)
    } catch (e) {
      problem = (e as Error).message
    }
    busy = false
  }
</script>

<Dialog {title} {close} large>
  <DeedForm
    {tools}
    kinds={only ? [only] : all}
    {value}
    start={only}
    change={(content, program) => {
      made = content ? { content, program } : null
      problem = ''
    }}
  />
  {#snippet buttons()}
    {#if problem}<p class="problem" role="alert">{problem}</p>{/if}
    {#if remove}<button type="button" class="first" onclick={remove}>Do nothing</button>{/if}
    <button type="button" onclick={close}>Cancel</button>
    <button type="button" class="main" disabled={!made || busy} onclick={finish}>{only ? 'Add' : 'Use this'}</button>
  {/snippet}
</Dialog>

<style>
  .problem { flex: 1 1 100%; color: var(--danger); }
</style>
