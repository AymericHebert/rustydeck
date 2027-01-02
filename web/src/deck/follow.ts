// When the iPad goes to another page by itself: the page of the program that is in front on the PC.

/**
 * - A program with a page brings it up. After it, the deck goes back to where it was.
 * - Whoever changes the page by hand wins, until another program comes to the front.
 * - The lock stops all of it, and nothing else.
 */
export class Follow {
  locked = false
  /** What is in front on the PC. `n` is another number for every change of the program. */
  private front: { n: number; page: string | null } | null = null
  /** Where the deck was before it changed by itself */
  private back: string | null = null
  private byHand = false

  told(n: number, page: string | null) {
    if (n !== this.front?.n) this.byHand = false
    this.front = { n, page }
  }

  turned() {
    this.byHand = true
    this.back = null
  }

  lock(locked: boolean) {
    this.locked = locked
    if (!locked) this.byHand = false
  }

  /** The page to go to now, if it isn't the one in view. */
  next(now: string): string | null {
    if (this.locked || this.byHand || !this.front) return null
    const { page } = this.front
    if (page !== null) {
      if (page === now) return null
      this.back ??= now
      return page
    }
    const { back } = this
    this.back = null
    return back === now ? null : back
  }
}
