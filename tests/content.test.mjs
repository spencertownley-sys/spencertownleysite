// Content that has to agree across files: copy in src/content/site.ts, the Room's objects,
// the Brain's nodes, the leaf positions on the links wall, and the frames the server allows.
// Runs without a build: Node strips the TypeScript types, and image imports resolve to stubs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { register } from 'node:module'
import { test } from 'node:test'

// `import x from './photo.webp'` becomes a string, as Vite would give, and import.meta.glob an empty set
register(
  'data:text/javascript,' +
    encodeURIComponent(`
      export async function load(url, context, next) {
        if (/\\.(webp|png|jpe?g|svg|woff2?)(\\?.*)?$/.test(url)) return { format: 'module', source: 'export default ' + JSON.stringify(url), shortCircuit: true }
        const r = await next(url, context)
        // Vite's import.meta.glob (the Room's crop images) has no Node equivalent: an empty set will do
        if (url.endsWith('.ts') && r.source && String(r.source).includes('import.meta.glob')) {
          return { ...r, source: String(r.source).replace(/import\\.meta\\.glob\\b[^(]*\\(/g, '((..._) => ({}))(') }
        }
        return r
      }`),
)

const site = await import('../src/content/site.ts')
const { brainNodes } = await import('../src/brain/nodes.ts')
const { wideArt, tallArt } = await import('../src/links/leaves.ts')
const { roomObjects } = await import('../src/room/objects.ts')

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')

test('no em dashes in the site copy (house style)', () => {
  for (const file of ['../src/content/site.ts', '../src/content/countries.ts', '../routes.mjs', '../index.html']) {
    assert.ok(!read(file).includes('\u2014'), `${file} has an em dash`)
  }
})

test('every Room object and its section point at each other', () => {
  for (const [id, obj] of Object.entries(roomObjects)) {
    const section = site.sectionById[obj.section]
    assert.ok(section, `${id} opens a section that does not exist (${obj.section})`)
    assert.equal(section.object, id, `${obj.section} should name ${id} as its object`)
  }
  for (const s of site.sections) if (s.object) assert.ok(roomObjects[s.object], `${s.id} names a Room object that does not exist (${s.object})`)
})

test('every section has exactly one Brain node, and every node is a section', () => {
  const ids = brainNodes.map((n) => n.id)
  assert.equal(new Set(ids).size, ids.length, 'a section has two nodes')
  for (const id of ids) assert.ok(site.sectionById[id], `node ${id} is not a section`)
  for (const s of site.sections) assert.ok(ids.includes(s.id), `${s.id} has no Brain node`)
})

test('every link on the plant wall has a leaf on both pictures', () => {
  for (const leaf of site.linkGarden.leaves) {
    assert.ok(wideArt.spots[leaf.id], `${leaf.id} has no leaf on the wide picture`)
    assert.ok(tallArt.spots[leaf.id], `${leaf.id} has no leaf on the tall picture`)
  }
  const ids = new Set(site.linkGarden.leaves.map((l) => l.id))
  for (const art of [wideArt, tallArt]) for (const id of Object.keys(art.spots)) assert.ok(ids.has(id), `leaf ${id} has no link`)
})

test('the server lets the laptop and the TV frame every project and game', () => {
  const frameSrc = read('../server.mjs').match(/"frame-src ([^"]+)"/)?.[1].split(' ') ?? []
  const urls = [...site.projects.map((p) => p.url), ...site.games.items.map((g) => g.url).filter(Boolean)]
  for (const url of urls) {
    if (url.startsWith('/')) continue // hosted here, under /play/
    assert.ok(frameSrc.includes(new URL(url).origin), `${url} is not allowed by frame-src in server.mjs`)
  }
})

test('Downbeat stays out of the band panel (Spencer asked)', () => {
  assert.ok(!/downbeat/i.test(JSON.stringify(site.music)), 'the music copy mentions Downbeat')
  const band = site.sectionById.music
  assert.ok(!/downbeat/i.test(`${band.title} ${band.subtitle} ${band.brain.teaser}`))
})

test('a game with a Share button links back to the TV with that game playing', () => {
  for (const g of site.games.items.filter((g) => g.share)) {
    assert.ok(g.url, `${g.id} shares but has no url`)
    assert.equal(g.share.path, `/games?play=${g.id}`, `${g.id} share path`)
    assert.ok(!/\u2014/.test(g.share.text + g.share.title), `${g.id} share copy has an em dash`)
  }
  assert.ok(site.games.items.some((g) => g.id === 'daily-glow' && g.share), 'Daily Glow is shareable')
})
