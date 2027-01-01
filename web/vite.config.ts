import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig } from 'vitest/config'

const here = (file: string) => new URL(file, import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1')

export default defineConfig({
  plugins: [svelte()],
  // The icons have one home, and it isn't here
  publicDir: here('../assets/icon'),
  build: {
    target: 'safari18',
    assetsInlineLimit: 0,
    rollupOptions: { input: [here('index.html'), here('test.html'), here('pc.html')] },
  },
  test: { include: ['src/**/*.test.ts'] },
})
