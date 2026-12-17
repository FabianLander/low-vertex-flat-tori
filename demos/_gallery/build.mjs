/**
 * Build one gallery demo into a portable folder: dist/gallery/<slug>/ (index.html, main.js,
 * relative paths). Leaves the repo's tracked index.html alone (unlike `npm run build`).
 *
 *   node demos/_gallery/build.mjs <slug> "<page title>"
 *   node demos/_gallery/build.mjs <slug> --dev        # dev server for that demo
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build, createServer } from 'vite'

const here = fileURLToPath(new URL('.', import.meta.url))
const root = resolve(here, '../..')
const [slug, arg] = process.argv.slice(2)
if (!slug) { console.error('usage: build.mjs <slug> [title|--dev]'); process.exit(1) }
const demoDir = resolve(root, 'demos', slug)
const title = arg && arg !== '--dev' ? arg : slug
writeFileSync(resolve(demoDir, 'index.html'), readFileSync(resolve(here, 'index.template.html'), 'utf8').replace('%TITLE%', title))

const config = {
  configFile: false,
  root: demoDir,
  base: './',
  logLevel: 'warn',
  resolve: {
    alias: {
      '@core': resolve(root, 'src/core'),
      '@display': resolve(root, 'src/display'),
      '@app': resolve(root, 'src/app'),
    },
  },
  build: {
    outDir: resolve(root, 'dist/gallery', slug),
    emptyOutDir: true,
    rollupOptions: { output: { entryFileNames: 'main.js', chunkFileNames: '[name].js', assetFileNames: 'assets/[name]-[hash][extname]' } },
  },
}
if (arg === '--dev') {
  const server = await createServer({ ...config, server: { port: 5900 } })
  await server.listen()
  server.printUrls()
} else {
  await build(config)
  console.log(`built → dist/gallery/${slug}/`)
}
