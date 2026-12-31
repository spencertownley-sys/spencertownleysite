// Writes dist/sitemap.xml from routes.mjs, so it only ever lists real, canonical routes.
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { ORIGIN, routes } from '../routes.mjs'

const out = fileURLToPath(new URL('../dist/sitemap.xml', import.meta.url))
const lastmod = new Date().toISOString().slice(0, 10)
const urls = Object.entries(routes)
  .filter(([, r]) => r.sitemap !== false)
  .map(([path]) => `  <url><loc>${ORIGIN}${path}</loc><lastmod>${lastmod}</lastmod></url>`)

await writeFile(out, `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`)
console.log(`sitemap: ${urls.length} URLs`)
