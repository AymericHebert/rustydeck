// Builds the concepts for the widgets into one file, to look at in a browser. Not part of the program:
// npx vite build -c vite.concepts.ts --outDir <folder>
// CONCEPT=stats makes the one for the PC stats, and without it comes the one for music and voice calls
import { svelte } from '@sveltejs/vite-plugin-svelte'
import { defineConfig, type Plugin } from 'vite'

const here = (file: string) => new URL(file, import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1')

const oneFile: Plugin = {
  name: 'one-file',
  enforce: 'post',
  generateBundle(_, bundle) {
    const files = Object.values(bundle)
    const page = files.find((f) => f.fileName.endsWith('.html'))
    if (page?.type !== 'asset') return
    let css = ''
    let code = ''
    for (const file of files) {
      if (file === page) continue
      // Everything is in this file, so there is nothing to load before
      if (file.type === 'chunk') code += file.code.replace(/__VITE_PRELOAD__\w*/g, 'void 0')
      else if (file.fileName.endsWith('.css')) css += file.source
      delete bundle[file.fileName]
    }
    const html = String(page.source).replace(/<script[^>]*src=[^>]*><\/script>|<link[^>]*rel="(stylesheet|modulepreload)"[^>]*>/g, '')
    page.source = html
      .replace('</head>', () => `<style>${css}</style></head>`)
      .replace('</body>', () => `<script type="module">${code.replaceAll('</script', '<\\/script')}</script></body>`)
  },
}

export default defineConfig({
  plugins: [svelte(), oneFile],
  publicDir: false,
  // All of Phosphor would be a megabyte. What the concepts need is in src/concepts/Pic.svelte
  resolve: { alias: [{ find: /^\.\/library\.ts$/, replacement: here('src/concepts/no-library.ts') }] },
  build: { target: 'safari18', assetsInlineLimit: () => true, rollupOptions: { input: here(process.env.CONCEPT === 'stats' ? 'stats.html' : 'concepts.html'), output: { codeSplitting: false } } },
})
