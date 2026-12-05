// The Room and the Brain hand their canvas to a worker (src/lib/offscreen.ts). A canvas can be
// handed over only once, so its worker has to survive React disposing a scene and starting a
// new one on the same element, and has to be shut down when nobody takes it back.
// Also checks the built site ships the two workers and serves them under the site's CSP.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

// offscreen.ts only needs window.setTimeout / clearTimeout from the page
globalThis.window = { setTimeout, clearTimeout }
const { claimWorker, handedOver, ownsWorker, releaseWorker } = await import('../src/lib/offscreen.ts')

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
  const workers = []
  const create = () => {
    const w = { terminated: false, terminate() { this.terminated = true } }
    workers.push(w)
    return w
  }
  return { canvas, workers, create }
}

test('the first claim makes a worker and hands the canvas over once', () => {
  const { canvas, workers, create } = fakes()
  const a = {}
  const { worker, offscreen } = claimWorker(canvas, a, create)
  assert.equal(workers.length, 1)
  assert.equal(worker, workers[0])
  assert.deepEqual(offscreen, { offscreen: true })
  assert.equal(canvas.transfers, 1)
  assert.ok(handedOver(canvas))
  assert.ok(ownsWorker(canvas, a))
})

test('a remount in the same tick takes the worker over without a second transfer', async () => {
  const { canvas, workers, create } = fakes()
  const a = {}
  const b = {}
  claimWorker(canvas, a, create)
  releaseWorker(canvas, a)
  const again = claimWorker(canvas, b, create)
  assert.equal(again.offscreen, null, 'the worker already has the canvas')
  assert.equal(again.worker, workers[0])
  assert.equal(workers.length, 1)
  assert.equal(canvas.transfers, 1)
  assert.ok(ownsWorker(canvas, b))
  assert.ok(!ownsWorker(canvas, a))
  await tick()
  assert.equal(workers[0].terminated, false, 'the new owner keeps it alive')
  // a late release from the old owner changes nothing
  releaseWorker(canvas, a)
  await tick()
  assert.equal(workers[0].terminated, false)
})

test('a worker nobody takes back is shut down, and cannot be claimed again', async () => {
  const { canvas, workers, create } = fakes()
  const a = {}
  claimWorker(canvas, a, create)
  releaseWorker(canvas, a)
  assert.equal(workers[0].terminated, false, 'not before the tick ends')
  await tick()
  assert.equal(workers[0].terminated, true)
  assert.throws(() => claimWorker(canvas, {}, create), /shut down/)
  assert.ok(handedOver(canvas), 'the page still cannot draw on that canvas')
})

test('a canvas that cannot be handed over is left alone and its worker stopped', () => {
  const { canvas, workers, create } = fakes()
  canvas.transfers = 1 // the next transfer throws
  assert.throws(() => claimWorker(canvas, {}, create), /already transferred/)
  assert.equal(workers[0].terminated, true)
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
})
