// Checks what crawlers get without JavaScript: run after `npm run build` (npm test).
// Starts server.mjs on a free port, fetches every route, and checks each response carries the
// page's own text, structured data and headers.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { routes } from '../routes.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
let server
let origin

const freePort = () =>
  new Promise((resolve) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => resolve(port))
    })
  })

before(async () => {
  assert.ok(existsSync(`${root}prerender/pages.json`), 'run `npm run build` first')
  const port = await freePort()
  origin = `http://127.0.0.1:${port}`
  server = spawn(process.execPath, ['server.mjs'], { cwd: root, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' } })
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(`${origin}/healthz`)).ok) return
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('server did not start')
})

after(() => server?.kill())

const get = async (path) => {
  const res = await fetch(origin + path)
  return { res, html: await res.text() }
}

/** The text inside #root, tags stripped: what a crawler that skips scripts reads. */
const rootText = (html) => {
  const m = html.match(/<div id="root">([\s\S]*?)<\/div>\s*<script/) ?? html.match(/<div id="root">([\s\S]*)<\/body>/)
  return (m?.[1] ?? '').replace(/<svg[\s\S]*?<\/svg>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ')
}
const words = (text) => text.split(' ').filter(Boolean).length

const graph = (html) => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)]
  return blocks.flatMap((b) => JSON.parse(b[1])['@graph'])
}

// A phrase from each page that only exists in its content, not in the head tags.
const expected = {
  '/': ['I find where work gets stuck', 'Seahawks Points Pool', 'Career and resume'],
  '/work': ['For recruiters and hiring managers', 'Email for the resume', 'Proof points, shipped'],
  '/projects': ['Seahawks Points Pool', 'Make That', 'Shortlist', 'Downbeat', 'spencertownley-sys'],
  '/photography': ['First birthday cake smash', 'Full portfolio'],
  '/video': ['Reel coming soon', 'Video portfolio'],
  '/youtube': ['Visit the channel', '@spencertownley'],
  '/music': ['I hold down the low end', '@spottedzebramusic'],
  '/countries': ['Botswana', 'Vatican City', 'Help me plan a trip'],
  '/trips': ['Slack day', 'The debrief'],
  '/games': ['Jimothy', 'More.', 'Smoosh'],
  '/links': ['Things I built', 'Band Instagram', 'hello@spencertownley.com'],
  '/thinking/how-i-build': ['Start with a real annoyance', 'The evidence'],
  '/thinking/framework': ['Reserved slot'],
  '/thinking/currently': ['Nothing written down yet'],
  '/thinking/travel-and-planning': ['process problem with better food'],
}

test('every route in routes.mjs has expectations here', () => {
  assert.deepEqual(Object.keys(expected).sort(), Object.keys(routes).sort())
})

for (const [path, phrases] of Object.entries(expected)) {
  test(`${path} serves its content without JavaScript`, async () => {
    const { res, html } = await get(path)
    assert.equal(res.status, 200)
    const text = rootText(html)
    for (const phrase of phrases) assert.ok(text.includes(phrase), `${path} is missing "${phrase}"`)
    assert.ok(words(text) >= 60, `${path} has only ${words(text)} words`)
    assert.match(html, /<div id="root"><div id="prerender">/)
    assert.match(html, /<h1>[^<]+/)
    assert.ok(!html.includes('—'), 'em dash')
    // The page's own canonical, and the CSP nonce for Cloudflare's injected script still works.
    assert.ok(html.includes(`<link rel="canonical" href="https://spencertownley.com${path}"`))
    assert.match(res.headers.get('content-security-policy'), /script-src 'self' 'nonce-[A-Za-z0-9+/=]{24}'/)
  })
}

test('structured data: Person and WebSite on every page, plus the page node', async () => {
  const pageType = {
    '/': 'ProfilePage',
    '/work': 'ProfilePage',
    '/projects': 'CollectionPage',
    '/games': 'CollectionPage',
    '/links': 'CollectionPage',
    '/photography': 'ImageGallery',
  }
  for (const path of Object.keys(routes)) {
    const nodes = graph((await get(path)).html)
    const types = nodes.map((n) => n['@type'])
    assert.deepEqual(types, ['Person', 'WebSite', pageType[path] ?? 'WebPage'], path)
    const page = nodes[2]
    assert.equal(page.url, `https://spencertownley.com${path}`)
    if (path !== '/') assert.equal(page.breadcrumb['@type'], 'BreadcrumbList')
  }
})

test('/projects lists each project as a CreativeWork', async () => {
  const page = graph((await get('/projects')).html)[2]
  const items = page.mainEntity.itemListElement.map((li) => li.item)
  assert.deepEqual(
    items.map((i) => i.name),
    ['Seahawks Points Pool', 'Make That', 'Shortlist', 'Downbeat'],
  )
  for (const i of items) {
    assert.equal(i['@type'], 'CreativeWork')
    assert.match(i.url, /^https:\/\//)
    assert.equal(i.creator['@id'], 'https://spencertownley.com/#person')
  }
})

test('/games lists the playable games with absolute URLs', async () => {
  const items = graph((await get('/games')).html)[2].mainEntity.itemListElement.map((li) => li.item)
  assert.deepEqual(
    items.map((i) => i.url),
    [
      'https://spencertownley.com/play/jimothy/',
      'https://makemorepaperclips.com/play.html',
      'https://spencertownley-sys.github.io/Merge_Game1/',
      'https://spencertownley-sys.github.io/Merge_Game1/?play=daily',
    ],
  )
})

test('unknown paths: 404, noindex, a readable not-found page and no structured data', async () => {
  const { res, html } = await get('/does-not-exist')
  assert.equal(res.status, 404)
  assert.match(html, /<meta name="robots" content="noindex"/)
  assert.ok(rootText(html).includes('Page not found'))
  assert.equal(graph(html).length, 0)
})

test('the snapshot stays hidden until the app replaces it, and shows without JavaScript', async () => {
  const { html } = await get('/work')
  const head = html.slice(0, html.indexOf('</head>'))
  assert.match(head, /<style>\s*#prerender\s*\{\s*display:\s*none;?\s*\}/)
  assert.match(head, /<noscript>\s*<style>[^<]*#prerender\s*\{[^}]*display:\s*block/)
})

test('the Room and Brain workers are served as same-origin scripts under the CSP', async () => {
  const { readdirSync } = await import('node:fs')
  const assets = readdirSync(`${root}dist/assets`)
  for (const name of ['roomWorker', 'brainWorker']) {
    const file = assets.find((f) => f.startsWith(`${name}-`) && f.endsWith('.js'))
    assert.ok(file, `${name} chunk missing`)
    const res = await fetch(`${origin}/assets/${file}`)
    assert.equal(res.status, 200)
    assert.match(res.headers.get('content-type'), /javascript/)
    // workers fall back to script-src ('self'); a worker-src or blob: policy is not needed
    const csp = res.headers.get('content-security-policy') ?? ''
    assert.match(csp, /script-src 'self'/)
    assert.doesNotMatch(csp, /worker-src/)
  }
})
