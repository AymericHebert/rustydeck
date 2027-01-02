<script lang="ts">
  // Anything with a value from 0 to 1: faders, sliders, dials and the seek bar. Moves along with the finger and never jumps.
  import type { Snippet } from 'svelte'
  import type { HTMLAttributes } from 'svelte/elements'
  import { type Holding, touch } from './touch.ts'

  interface Props extends HTMLAttributes<HTMLDivElement> {
    label: string
    value: number
    text?: string
    set: (value: number) => void
    /** The finger has let go */
    done?: () => void
    /** Up and down leaves sideways to the pages. The other two keep the finger. */
    axis?: 'up' | 'sideways' | 'turn'
    tap?: () => void
    hold?: () => void
    holdFor?: number
    holding?: (now: Holding) => void
    children: Snippet
  }
  const { label, value, text, set, done, axis = 'up', tap, hold, holdFor, holding, children, ...rest }: Props = $props()

  /** How far a dial turns, in degrees. */
  const TURN = 270
  let node: HTMLDivElement
  let held = $state(false)

  const change = (by: number) => set(Math.min(1, Math.max(0, value + by)))

  function slide(dx: number, dy: number, e: PointerEvent) {
    const track = node.querySelector('[data-track]') ?? node
    const box = track.getBoundingClientRect()
    if (axis === 'up') return change(-dy / box.height)
    if (axis === 'sideways') return change(dx / box.width)
    const angle = (x: number, y: number) => Math.atan2(y - box.top - box.height / 2, x - box.left - box.width / 2) * (180 / Math.PI)
    const turned = angle(e.clientX, e.clientY) - angle(e.clientX - dx, e.clientY - dy)
    change((((turned + 540) % 360) - 180) / TURN)
  }

  function keys(e: KeyboardEvent) {
    const by = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05 }[e.key]
    if (by) {
      change(by)
      done?.()
    } else if (e.key === 'Enter' || e.key === ' ') tap?.()
    else return
    e.preventDefault()
  }
</script>

<div
  {...rest}
  bind:this={node}
  role="slider"
  tabindex="0"
  aria-label={label}
  aria-valuemin="0"
  aria-valuemax="100"
  aria-valuenow={Math.round(value * 100)}
  aria-valuetext={text}
  aria-orientation={axis === 'up' ? 'vertical' : 'horizontal'}
  data-keeps-finger={axis === 'up' ? undefined : ''}
  data-pressed={held || undefined}
  style:--value={value}
  onkeydown={keys}
  {@attach touch(() => ({
    press: (on) => (held = on),
    tap,
    hold,
    holdFor,
    holding,
    slide,
    end: done,
    ways: axis === 'up' ? undefined : 'all',
  }))}
>
  {@render children()}
</div>
