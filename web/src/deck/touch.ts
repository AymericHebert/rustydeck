import type { Attachment } from 'svelte/attachments'

/** A finger that moves less than this is still a tap. */
const SLOP = 10
/** Where something happens when held, a longer touch than this is no tap: letting go too early does nothing. */
const TAP = 450
const SWIPE = 36

export type Holding = 'waiting' | 'done' | null

export interface Touch {
  press?: (on: boolean, x: number, y: number) => void
  tap?: () => void
  hold?: () => void
  /** How long a hold takes, in milliseconds */
  holdFor?: number
  /** For showing how far a hold is: it has begun, it has just worked, or it became something else. */
  holding?: (now: Holding) => void
  swipe?: (way: 'up' | 'down') => void
  /** Follows the finger, in pixels since the last call. */
  slide?: (dx: number, dy: number, event: PointerEvent) => void
  /** Called once after a slide. */
  end?: () => void
  /** What `slide` follows. Without it only up and down, and sideways belongs to the pages. With `sideways`, up and down belongs to a list. */
  ways?: 'all' | 'sideways'
}

/** Sideways or not? Tiles and pages both ask this about the same movement, so they always agree. */
export const direction = (dx: number, dy: number) => (Math.hypot(dx, dy) < SLOP ? null : Math.abs(dx) > Math.abs(dy) ? 'x' : 'y')

type Phase = 'pressed' | 'held' | 'sliding' | 'swiping' | 'over'

/** Tap, hold, swipe and slide on one element. Every finger counts on its own, so two faders can move at once. */
export function touch(read: () => Touch): Attachment<HTMLElement> {
  return (node) => {
    const fingers = new Map<number, { x: number; y: number; lastX: number; lastY: number; at: number; phase: Phase; timer?: ReturnType<typeof setTimeout> }>()

    function down(e: PointerEvent) {
      if (e.button !== 0) return
      node.setPointerCapture(e.pointerId)
      const finger = { x: e.clientX, y: e.clientY, lastX: e.clientX, lastY: e.clientY, at: e.timeStamp, phase: 'pressed' as Phase }
      fingers.set(e.pointerId, finger)
      const { press, hold, holdFor } = read()
      const box = node.getBoundingClientRect()
      press?.(true, e.clientX - box.left, e.clientY - box.top)
      if (!hold) return
      read().holding?.('waiting')
      Object.assign(finger, {
        timer: setTimeout(() => {
          finger.phase = 'held'
          read().press?.(false, 0, 0)
          read().holding?.('done')
          hold()
        }, holdFor),
      })
    }

    function move(e: PointerEvent) {
      const finger = fingers.get(e.pointerId)
      if (!finger) return
      const { press, swipe, slide, ways, holding } = read()
      const way = direction(e.clientX - finger.x, e.clientY - finger.y)
      if (finger.phase === 'pressed' && way) {
        clearTimeout(finger.timer)
        holding?.(null)
        if (slide && (ways === 'all' || way === (ways ? 'x' : 'y'))) finger.phase = 'sliding'
        else {
          finger.phase = swipe && way === 'y' ? 'swiping' : 'over'
          press?.(false, 0, 0)
        }
        // Only the first bit is lost, however fast the finger is, so that nothing jumps
        const [dx, dy] = [e.clientX - finger.x, e.clientY - finger.y]
        const lost = SLOP / Math.hypot(dx, dy)
        finger.lastX = finger.x + dx * lost
        finger.lastY = finger.y + dy * lost
      }
      if (finger.phase === 'sliding') {
        slide?.(e.clientX - finger.lastX, e.clientY - finger.lastY, e)
        finger.lastX = e.clientX
        finger.lastY = e.clientY
      }
      if (finger.phase === 'swiping' && Math.abs(e.clientY - finger.y) > SWIPE) {
        finger.phase = 'over'
        swipe?.(e.clientY < finger.y ? 'up' : 'down')
      }
    }

    function up(e: PointerEvent) {
      const finger = fingers.get(e.pointerId)
      if (!finger) return
      fingers.delete(e.pointerId)
      clearTimeout(finger.timer)
      const { press, tap, hold, end, holding } = read()
      if (finger.phase === 'pressed') holding?.(null)
      if (finger.phase === 'pressed' || finger.phase === 'sliding') press?.(false, 0, 0)
      if (finger.phase === 'sliding') end?.()
      if (finger.phase === 'pressed' && e.type === 'pointerup' && !(hold && e.timeStamp - finger.at > TAP)) tap?.()
    }

    // Keyboards and screen readers click without a finger
    const click = (e: MouseEvent) => e.detail === 0 && read().tap?.()

    // After a touch, the browser also clicks on whatever is there by then, such as a folder that has just opened
    const noClick = (e: TouchEvent) => e.cancelable && e.preventDefault()

    const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, touchend: noClick, click }
    for (const [name, run] of Object.entries(events)) node.addEventListener(name, run as EventListener)
    return () => {
      for (const { timer } of fingers.values()) clearTimeout(timer)
      for (const [name, run] of Object.entries(events)) node.removeEventListener(name, run as EventListener)
    }
  }
}
