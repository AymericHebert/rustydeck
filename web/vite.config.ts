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
    rollupOptions: { input: ['index', 'setup', 'pc', 'example'].map((page) => here(`${page}.html`)) },
  },
  // The tests get the Svelte for browsers. In the one for servers, effects never run
  resolve: process.env.VITEST ? { conditions: ['browser'] } : {},
  test: { include: ['src/**/*.test.ts'], environment: './src/test-environment.ts', server: { deps: { inline: ['svelte'] } } },
})
