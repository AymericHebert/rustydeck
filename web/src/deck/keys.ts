// The key that proves that this iPad is paired. It is in two places, because a Home Screen app starts with an empty storage:
// in the storage, and in the address after "#", which never leaves the iPad and which "Add to Home Screen" saves.

export class Keys {
  private tries: string[]

  constructor() {
    const both = [localStorage.getItem('key'), part('key')]
    // The storage first: the address on the Home Screen stays the same, also after pairing again
    this.tries = [...new Set(both)].filter((k) => k !== null)
  }

  get current() {
    return this.tries[0]
  }

  works() {
    const key = this.current!
    localStorage.setItem('key', key)
    if (part('key') !== key) history.replaceState(null, '', `#key=${key}`)
  }

  /** Says whether there is another one to try. */
  wrong() {
    this.tries.shift()
    if (this.current === undefined) localStorage.removeItem('key')
    return this.current !== undefined
  }
}

/** Loads the page again with the new key in its address, so that "Add to Home Screen" is sure to save it. */
export function useNewKey(key: string) {
  localStorage.setItem('key', key)
  history.replaceState(null, '', `#key=${key}`)
  location.reload()
}

/** The code from the QR code, if the page was opened with it. */
export const scannedCode = () => part('pair')

const part = (name: string) => new URLSearchParams(location.hash.slice(1)).get(name)
