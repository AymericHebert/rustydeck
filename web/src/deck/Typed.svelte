<script lang="ts">
  // A name in a panel. All that is typed in one go is one step for Undo.
  import type { Deck } from './deck.svelte.ts'

  interface Props { label: string; value: string; deck: Deck; change: (text: string) => void; /** Goes back to the old name if it is left empty */ needed?: boolean }
  const { label, value, deck, change, needed = false }: Props = $props()

  const id = $props.id()
  let typed = false
  let before = ''
</script>

<div class="part">
  <label for={id}>{label}</label>
  <input
    {id}
    class="field"
    {value}
    maxlength="24"
    autocomplete="off"
    onfocus={() => {
      typed = false
      before = value
    }}
    oninput={(e) => {
      const text = e.currentTarget.value
      if (needed && !text.trim()) return
      if (!typed) deck.remember()
      typed = true
      change(text)
    }}
    onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    onblur={(e) => {
      if (needed && !e.currentTarget.value.trim()) {
        e.currentTarget.value = before
        if (typed) change(before)
      }
      scrollTo(0, 0)
    }}
  />
</div>
