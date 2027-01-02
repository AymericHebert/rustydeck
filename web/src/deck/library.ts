import { icons } from '@phosphor-icons/core'
import type { Entry } from './library.svelte.ts'

const files = import.meta.glob<string>('/node_modules/@phosphor-icons/core/assets/regular/*.svg', { query: '?raw', import: 'default', eager: true })

export const svgs = Object.fromEntries(Object.entries(files).map(([path, svg]) => [path.slice(path.lastIndexOf('/') + 1, -4), svg]))

export const entries: Entry[] = icons
  .filter(({ name }) => svgs[name])
  .map(({ name, tags, categories }) => ({ name, words: [name.replaceAll('-', ' '), ...tags, ...categories].join(' ').toLowerCase() }))
