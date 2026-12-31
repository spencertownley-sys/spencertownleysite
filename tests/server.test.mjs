// What server.mjs promises: redirects, real 404s, caching, framing and path safety.
// Needs a build first (npm run build); npm test runs it with the rest.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { request } from 'node:http'
import { existsSync, readdirSync } from 'node:fs'
import { createServer } from 'node:net'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'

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
  assert.ok(existsSync(`${root}dist/index.html`), 'run `npm run build` first')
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

const head = (path, headers = {}) => fetch(origin + path, { redirect: 'manual', headers })

/** A request with its own Host header (fetch will not send one). */
const withHost = (path, host) =>
  new Promise((resolve, reject) => {
    const req = request(origin + path, { headers: { host } }, (res) => {
      res.resume()
      resolve(res)
    })
    req.on('error', reject)
    req.end()
  })

test('www and /index.html redirect to the one canonical address', async () => {
  const www = await withHost('/work?x=1', 'www.spencertownley.com')
  assert.equal(www.statusCode, 301)
  assert.equal(www.headers.location, 'https://spencertownley.com/work?x=1')
  const index = await head('/index.html')
  assert.equal(index.status, 301)
  assert.equal(index.headers.get('location'), '/')
})

test('unknown and removed pages are real 404s, kept out of search', async () => {
  for (const path of ['/nope', '/writing', '/listen']) {
    const res = await head(path)
    assert.equal(res.status, 404, path)
    assert.match(await res.text(), /<meta name="robots" content="noindex"/, path)
  }
})

test('placeholder pages load but stay out of search until they have content', async () => {
  for (const path of ['/thinking/framework', '/thinking/currently']) {
    const res = await head(path)
    assert.equal(res.status, 200, path)
    assert.match(await res.text(), /<meta name="robots" content="noindex"/, path)
  }
  assert.doesNotMatch(await (await head('/work')).text(), /name="robots"/)
})

test('hashed files are cached forever, everything else is checked each time', async () => {
  const js = readdirSync(`${root}dist/assets`).find((f) => /^index-.*\.js$/.test(f))
  const asset = await head(`/assets/${js}`, { 'accept-encoding': 'br' })
  assert.equal(asset.status, 200)
  assert.match(asset.headers.get('cache-control'), /immutable/)
  assert.equal(asset.headers.get('content-encoding'), 'br')
  assert.equal((await head('/')).headers.get('cache-control'), 'no-cache')
  assert.equal((await head('/favicon.svg')).headers.get('cache-control'), 'no-cache')
})

test('only the hosted games may be framed, and only by the site', async () => {
  const page = await head('/')
  assert.equal(page.headers.get('x-frame-options'), 'DENY')
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/)
  const game = await head('/play/jimothy/')
  assert.equal(game.status, 200)
  assert.equal(game.headers.get('x-frame-options'), 'SAMEORIGIN')
  const bare = await head('/play/jimothy')
  assert.equal(bare.status, 301)
  assert.equal(bare.headers.get('location'), '/play/jimothy/')
})

test('paths outside the site are refused', async () => {
  for (const path of ['/..%2f..%2fetc%2fpasswd', '/%2e%2e/server.mjs', '/assets/..%2f..%2fpackage.json']) {
    const res = await head(path)
    assert.ok([400, 403, 404].includes(res.status), `${path} -> ${res.status}`)
  }
  const post = await fetch(origin + '/', { method: 'POST' })
  assert.equal(post.status, 405)
})
