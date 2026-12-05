// Prerenders the text of every route in routes.mjs (see src/prerender/entry.tsx) and writes
// prerender/pages.json, which server.mjs reads to put each page's content and JSON-LD into
// the HTML it serves. The folder sits outside dist/ so it is never served as a file.
// Runs after `vite build`.
import { mkdir, writeFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { build } from 'vite'
import { ORIGIN, pageTitle, routes } from '../routes.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const outDir = fileURLToPath(new URL('../prerender/', import.meta.url))

// Bundle the content components for Node (dependencies stay external, loaded from node_modules).
await build({
  root,
  configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
  logLevel: 'warn',
  build: {
    ssr: 'src/prerender/entry.tsx',
    outDir: 'prerender/ssr',
    emptyOutDir: true,
    copyPublicDir: false,
    rollupOptions: { output: { entryFileNames: 'entry.mjs' } },
  },
})

const { paths, renderPage } = await import(pathToFileURL(`${outDir}ssr/entry.mjs`).href)

// routes.mjs (server, sitemap) and the app's sections must describe the same pages.
const known = Object.keys(routes).sort()
const rendered = [...paths].sort()
if (known.join() !== rendered.join()) {
  throw new Error(`routes.mjs and src/content/site.ts disagree:\n  routes.mjs: ${known.join(' ')}\n  site.ts:    ${rendered.join(' ')}`)
}

const pages = {}
for (const path of known) {
  pages[path] = renderPage(path, { title: pageTitle(path), description: routes[path].description, url: ORIGIN + path })
  if (/\u2014/.test(pages[path].html)) throw new Error(`em dash in the prerendered ${path}`)
}
pages['404'] = renderPage('/__not_found__', null)

await mkdir(outDir, { recursive: true })
await writeFile(`${outDir}pages.json`, JSON.stringify(pages))
console.log(`prerender: ${known.length} routes + 404`)
