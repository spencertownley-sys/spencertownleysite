// Minimal static server for Railway. Serves dist/ with precompressed assets,
// long-lived caching for hashed files, security headers, and SPA fallback.
// No dependencies on purpose.

import { createServer } from 'node:http'
import { randomBytes } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { ORIGIN, pageTitle, routes } from './routes.mjs'

const PORT = Number(process.env.PORT) || 3000
const HOST = process.env.HOST || '0.0.0.0'
const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, 'dist')
// Each route's prerendered content and JSON-LD (scripts/prerender.mjs), kept outside dist/.
const PAGES = join(HERE, 'prerender', 'pages.json')

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.tmj': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
}

const SECURITY = {
  // No preload: that is a separate, hard-to-undo opt-in.
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), browsing-topics=()',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'self' blob:",
    // live previews of the side projects on the laptop desktop, and the games on the TV
    // ('self' for the games hosted here, under /play/)
    "frame-src 'self' https://points-pool-production.up.railway.app https://makethat.wtf https://shortlist.spencertownley.workers.dev https://trydownbeat.app https://spencertownley-sys.github.io https://makemorepaperclips.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
}

// Games hosted on the site itself (public/play/<game>/, built elsewhere and copied in) play
// on the TV, so the site may frame them. Same rules otherwise.
const GAME_SECURITY = {
  ...SECURITY,
  'X-Frame-Options': 'SAMEORIGIN',
  'Content-Security-Policy': SECURITY['Content-Security-Policy'].replace("frame-ancestors 'none'", "frame-ancestors 'self'"),
}

async function fileInfo(path) {
  try {
    const s = await stat(path)
    return s.isFile() ? s : null
  } catch {
    return null
  }
}

// The app shell with route-specific head tags (routes.mjs), each route's prerendered text
// inside #root and its JSON-LD in the head (prerender/pages.json), cached per path until
// dist/index.html or pages.json changes. Unknown paths get the shell marked noindex, with a 404.
let shellCache = { key: '', base: '', prerendered: {}, pages: new Map() }

const escapeAttr = (v) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

function renderShell(base, path, prerendered = {}) {
  const route = routes[path]
  const title = escapeAttr(pageTitle(path))
  const page = prerendered[route ? path : '404']
  let html = base.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`)
  if (page) {
    // Function replacers, so a `$` in the content is never read as a replacement pattern.
    html = html.replace('<div id="root"></div>', () => `<div id="root">${page.html}</div>`)
    if (page.jsonLd) html = html.replace('</head>', () => `<script type="application/ld+json">${page.jsonLd}</script>\n  </head>`)
  }
  if (!route) {
    return html
      .replace(/<link rel="canonical"[^>]*>/, '<meta name="robots" content="noindex" />')
      .replace(/<meta property="og:url"[^>]*>\s*/, '')
  }
  const desc = escapeAttr(route.description)
  const url = ORIGIN + (path === '/' ? '/' : path)
  // placeholder pages (kept out of the sitemap) stay out of search results until they have content
  if (route.sitemap === false) html = html.replace('</head>', '<meta name="robots" content="noindex" />\n  </head>')
  return html
    .replace(/<meta\s+name="description"\s+content="[^"]*"\s*\/>/, `<meta name="description" content="${desc}" />`)
    .replace(/<link rel="canonical" href="[^"]*"/, `<link rel="canonical" href="${url}"`)
    .replace(/<meta property="og:url" content="[^"]*"/, `<meta property="og:url" content="${url}"`)
    .replace(/<meta property="og:title" content="[^"]*"/, `<meta property="og:title" content="${title}"`)
    .replace(/<meta property="og:description" content="[^"]*"/, `<meta property="og:description" content="${desc}"`)
}

async function shell(path) {
  const file = join(ROOT, 'index.html')
  const pagesInfo = await fileInfo(PAGES)
  const key = `${(await stat(file)).mtimeMs}:${pagesInfo?.mtimeMs ?? 0}`
  if (key !== shellCache.key) {
    const prerendered = pagesInfo ? JSON.parse(await readFile(PAGES, 'utf8')) : {}
    if (!pagesInfo) console.warn('prerender/pages.json is missing: serving the shell without page content (run npm run build)')
    shellCache = { key, base: await readFile(file, 'utf8'), prerendered, pages: new Map() }
  }
  const cacheKey = routes[path] ? path : null
  let body = shellCache.pages.get(cacheKey)
  if (!body) {
    body = Buffer.from(renderShell(shellCache.base, path, shellCache.prerendered))
    shellCache.pages.set(cacheKey, body)
  }
  return body
}

// Cloudflare injects an inline script (JavaScript detections) into HTML responses. Its docs:
// when the CSP header carries a nonce, Cloudflare puts that nonce on the script it injects.
// So each shell response gets a fresh nonce, and nothing else inline is allowed.
function shellSecurity() {
  const nonce = randomBytes(16).toString('base64')
  return {
    ...SECURITY,
    'Content-Security-Policy': SECURITY['Content-Security-Policy'].replace("script-src 'self'", `script-src 'self' 'nonce-${nonce}'`),
  }
}

// Hashed build files (Vite's name-[hash].ext) never change: under /assets/, and in a hosted
// game's own assets folder (/play/<game>/assets/index-DsVjl8yH.js).
const immutable = (pathname) =>
  pathname.startsWith('/assets/') || /^\/play\/[^/]+\/assets\/[^/]+-[\w-]{8}\.(?:js|css)$/.test(pathname)

const server = createServer(async (req, res) => {
  try {
    const host = req.headers.host || ''
    if (host.startsWith('www.')) {
      // to the one canonical origin, not to whatever the Host header claims
      res.writeHead(301, { Location: `${ORIGIN}${req.url}` })
      return res.end()
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' })
      return res.end()
    }

    const url = new URL(req.url || '/', 'http://localhost')
    // the bare shell would have no page text and no nonce; the home page is "/"
    if (url.pathname === '/index.html') {
      res.writeHead(301, { Location: `/${url.search}` })
      return res.end()
    }
    if (url.pathname === '/healthz') {
      res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
      return res.end('ok')
    }

    let pathname
    try {
      pathname = decodeURIComponent(url.pathname)
    } catch {
      res.writeHead(400)
      return res.end()
    }
    let file = normalize(join(ROOT, pathname))
    if (file !== ROOT && !file.startsWith(ROOT + sep)) {
      res.writeHead(403)
      return res.end()
    }

    // a hosted game is a folder with its own index.html
    const game = pathname.startsWith('/play/')
    if (game && pathname.endsWith('/')) file = join(file, 'index.html')
    const info = pathname.endsWith('/') && !game ? null : await fileInfo(file)
    if (!info) {
      if (game && !extname(pathname) && !pathname.endsWith('/') && (await fileInfo(join(file, 'index.html')))) {
        // its relative asset paths need the trailing slash
        res.writeHead(301, { Location: `${url.pathname}/${url.search}` })
        return res.end()
      }
      if (extname(pathname)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', ...SECURITY })
        return res.end('Not found')
      }
      // App route: serve the shell with its own head tags and let the client router take it.
      // Paths the app does not know get the same shell with a real 404 status.
      const route = pathname.replace(/\/+$/, '') || '/'
      const body = await shell(route)
      res.writeHead(routes[route] ? 200 : 404, {
        'Content-Type': TYPES['.html'],
        'Cache-Control': 'no-cache',
        'Content-Length': body.length,
        ...shellSecurity(),
      })
      return res.end(req.method === 'HEAD' ? undefined : body)
    }

    const ext = extname(file).toLowerCase()
    const headers = {
      'Content-Type': TYPES[ext] || 'application/octet-stream',
      // Hashed build files never change. Everything else keeps its name across
      // deploys, so browsers must check back (a cheap 304 when nothing changed).
      'Cache-Control': immutable(pathname) ? 'public, max-age=31536000, immutable' : 'no-cache',
      ETag: `"${info.size.toString(36)}-${info.mtimeMs.toString(36)}"`,
      'Last-Modified': info.mtime.toUTCString(),
      Vary: 'Accept-Encoding',
      ...(game ? GAME_SECURITY : SECURITY),
    }
    if (req.headers['if-none-match'] === headers.ETag) {
      res.writeHead(304, headers)
      return res.end()
    }

    let target = file
    let size = info.size
    const accept = String(req.headers['accept-encoding'] || '')
    for (const [enc, suffix] of [
      ['br', '.br'],
      ['gzip', '.gz'],
    ]) {
      if (!accept.includes(enc)) continue
      const alt = await fileInfo(file + suffix)
      if (alt) {
        target = file + suffix
        size = alt.size
        headers['Content-Encoding'] = enc
        break
      }
    }
    headers['Content-Length'] = size
    res.writeHead(200, headers)
    if (req.method === 'HEAD') return res.end()
    createReadStream(target)
      .on('error', (err) => {
        console.error(err)
        res.destroy()
      })
      .pipe(res)
  } catch (err) {
    console.error(err)
    if (!res.headersSent) res.writeHead(500)
    res.end()
  }
})

server.listen(PORT, HOST, () => {
  console.log(`spencertownley.com listening on http://${HOST}:${PORT}`)
})
