// The Room and the Brain hand their canvas to a worker (src/lib/offscreen.ts). A canvas can be
// handed over only once, so its worker has to survive React disposing a scene and starting a
// new one on the same element, and has to be shut down when nobody takes it back. The worker is
// asked first whether it can draw at all, so a no leaves the canvas for the page to draw on.
// Also checks the built site ships the two workers and serves them under the site's CSP.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

// offscreen.ts only needs window.setTimeout / clearTimeout from the page
globalThis.window = { setTimeout, clearTimeout }
const { canDrawHere, handedOver, handOver, ownsWorker, probeWorker, reclaimWorker, releaseWorker } = await import('../src/lib/offscreen.ts')

const tick = () => new Promise((r) => setTimeout(r, 5))

function fakes() {
  const canvas = {
    transfers: 0,
    transferControlToOffscreen() {
      this.transfers++
      if (this.transfers > 1) throw new Error('InvalidStateError: already transferred')
      return { offscreen: true }
    },
  }
  const worker = { terminated: false, terminate() { this.terminated = true } }
  return { canvas, worker }
}

/** A worker that answers the probe with `answer` ('yes', 'no' or 'error'). */
function probed(answer) {
  const listeners = { message: new Set(), error: new Set() }
  const worker = {
    posted: [],
    addEventListener: (t, f) => listeners[t].add(f),
    removeEventListener: (t, f) => listeners[t].delete(f),
    postMessage(m) {
      this.posted.push(m)
      queueMicrotask(() => {
        if (answer === 'error') listeners.error.forEach((f) => f(new Event('error')))
        else listeners.message.forEach((f) => f({ data: { type: 'probe', ok: answer === 'yes' } }))
      })
    },
    listeners,
  }
  return worker
}

test('the worker is asked whether it can draw before the canvas is handed over', async () => {
  const yes = probed('yes')
  assert.equal(await probeWorker(yes, 'webgl2'), true)
  assert.deepEqual(yes.posted, [{ type: 'probe', context: 'webgl2' }])
  assert.equal(yes.listeners.message.size + yes.listeners.error.size, 0, 'it stops listening once answered')
  assert.equal(await probeWorker(probed('no'), 'webgl'), false)
  assert.equal(await probeWorker(probed('error'), 'webgl'), false, 'a worker that fails to start counts as a no')
  // outside a browser there is no OffscreenCanvas, so the worker-side check says no
  assert.equal(canDrawHere('webgl'), false)
})

test('handing over transfers the canvas once and records its worker', () => {
  const { canvas, worker } = fakes()
  const a = {}
  assert.ok(!handedOver(canvas))
  const offscreen = handOver(canvas, worker, a)
  assert.deepEqual(offscreen, { offscreen: true })
  assert.equal(canvas.transfers, 1)
  assert.ok(handedOver(canvas))
  assert.ok(ownsWorker(canvas, a))
})

test('a remount in the same tick takes the worker over without a second transfer', async () => {
  const { canvas, worker } = fakes()
  const a = {}
  const b = {}
  handOver(canvas, worker, a)
  releaseWorker(canvas, a)
  assert.equal(reclaimWorker(canvas, b), worker)
  assert.equal(canvas.transfers, 1)
  assert.ok(ownsWorker(canvas, b))
  assert.ok(!ownsWorker(canvas, a))
  await tick()
  assert.equal(worker.terminated, false, 'the new owner keeps it alive')
  // a late release from the old owner changes nothing
  releaseWorker(canvas, a)
  await tick()
  assert.equal(worker.terminated, false)
})

test('a worker nobody takes back is shut down, and cannot be claimed again', async () => {
  const { canvas, worker } = fakes()
  const a = {}
  handOver(canvas, worker, a)
  releaseWorker(canvas, a)
  assert.equal(worker.terminated, false, 'not before the tick ends')
  await tick()
  assert.equal(worker.terminated, true)
  assert.throws(() => reclaimWorker(canvas, {}), /shut down/)
  assert.ok(handedOver(canvas), 'the page still cannot draw on that canvas')
})

test('a canvas that cannot be handed over is left alone', () => {
  const { canvas, worker } = fakes()
  canvas.transfers = 1 // the next transfer throws
  assert.throws(() => handOver(canvas, worker, {}), /already transferred/)
  assert.ok(!handedOver(canvas))
})

test('the build ships both workers, loaded from the site itself', () => {
  const dist = fileURLToPath(new URL('../dist/assets/', import.meta.url))
  const files = readdirSync(dist)
  const room = files.find((f) => /^roomWorker-.*\.js$/.test(f))
  const brain = files.find((f) => /^brainWorker-.*\.js$/.test(f))
  assert.ok(room, 'run `npm run build` first: no roomWorker chunk')
  assert.ok(brain, 'no brainWorker chunk')
  const main = files.filter((f) => /^index-.*\.js$/.test(f)).map((f) => readFileSync(dist + f, 'utf8')).join('\n')
  assert.match(main, new RegExp(`/assets/${room}`), 'the main bundle starts the room worker')
  const scene = files.filter((f) => /^BrainScene-.*\.js$/.test(f)).map((f) => readFileSync(dist + f, 'utf8')).join('\n')
  assert.match(scene, new RegExp(`/assets/${brain}`), 'the Brain chunk starts the brain worker')
  assert.doesNotMatch(scene, /WebGLRenderer/, 'three.js stays out of the Brain chunk (it lives in the worker)')
  // the worker draws the whole room: it must carry the shader
  assert.match(readFileSync(dist + room, 'utf8'), /uSqPos/)
  // both answer the question asked before the canvas is handed over
  for (const f of [room, brain]) assert.match(readFileSync(dist + f, 'utf8'), /probe/)
})
