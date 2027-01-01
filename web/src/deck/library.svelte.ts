// All of Phosphor's icons. Large, so they come only when somebody searches, or a tile uses one that isn't in icons.ts.
export interface Entry { name: string; /** In small letters */ words: string }
interface Library { svgs: Record<string, string>; entries: Entry[] }

let library = $state.raw<Library | null>(null)
let asked = false

export function loadLibrary() {
  if (asked) return
  asked = true
  import('./library.ts').then(
    (found) => (library = found),
    () => setTimeout(() => (asked = false), 3000),
  )
}

export const isIconName = (name: string) => /^[a-z]+(-[a-z0-9]+)*$/.test(name)

export const entries = () => library?.entries ?? []

export function fromLibrary(name: string) {
  if (!isIconName(name)) return undefined
  if (!library) loadLibrary()
  return library?.svgs[name]
}
