// Runs the Room's renderer (roomGL.ts) off the page's main thread, on the OffscreenCanvas
// that roomView.ts hands over. The page sends the camera for each frame; the shader's work
// then happens here, so slow GPUs (and software WebGL) cannot block scrolling, input or
// the hotspots. Messages are described by RoomWorkerIn / RoomWorkerOut.

import { canDrawHere } from '../lib/offscreen'
import { RoomGL, type RoomFrame, type RoomGLSetup } from './roomGL'

export type RoomWorkerIn =
  /** Asked before the canvas is handed over: can this worker draw with WebGL? */
  | { type: 'probe'; context: 'webgl' | 'webgl2' }
  | { type: 'init'; canvas?: OffscreenCanvas; setup: RoomGLSetup }
  | { type: 'size'; width: number; height: number }
  | { type: 'photo'; src: string; id: number }
  /** An image the page loaded and decoded (null if that failed). */
  | { type: 'image'; src: string; bitmap: ImageBitmap | null }
  | { type: 'frame'; frame: RoomFrame }
  | { type: 'dispose' }

export type RoomWorkerOut =
  | { type: 'probe'; ok: boolean }
  | { type: 'failed' }
  | { type: 'uploaded' }
  | { type: 'photo'; id: number }
  | { type: 'drawn' }
  /** The GPU dropped the context (phones do, in background tabs) and gave it back: the page sets the scene up again. */
  | { type: 'restored' }

// The same OffscreenCanvas stays with this worker for its whole life: a canvas can only be
// transferred once, so a new RoomView on the same element (React remounting it) reuses the worker.
let canvas: OffscreenCanvas | null = null
let gl: RoomGL | null = null
const send = (m: RoomWorkerOut) => postMessage(m)

// A lost context comes back only if the loss is cancelled; once it is back, every texture and
// program is gone, so the page starts the scene over (fresh images, same canvas, this worker).
let watched: OffscreenCanvas | null = null
const watch = (c: OffscreenCanvas) => {
  if (watched === c) return
  watched = c
  c.addEventListener('webglcontextlost', (e) => {
    e.preventDefault()
    gl?.contextLost()
  })
  c.addEventListener('webglcontextrestored', () => send({ type: 'restored' }))
}

// The page loads every image itself, as <img> loads at the same moment and priority as before
// the worker (the worker would only start once its own script had loaded), and sends each one
// over as an ImageBitmap, decoded with the options texImage2D applies to an <img>.
const images = new Map<string, { promise: Promise<ImageBitmap | null>; resolve: (b: ImageBitmap | null) => void }>()
const imageFor = (src: string) => {
  let entry = images.get(src)
  if (!entry) {
    let resolve!: (b: ImageBitmap | null) => void
    const promise = new Promise<ImageBitmap | null>((r) => (resolve = r))
    entry = { promise, resolve }
    images.set(src, entry)
  }
  return entry
}
const load = async (src: string) => {
  const entry = imageFor(src)
  const bitmap = await entry.promise
  // a bitmap is uploaded once and closed; a later request (a remount) waits for a fresh one
  images.delete(src)
  if (!bitmap) throw new Error(`could not load ${src}`)
  return bitmap
}

onmessage = (e: MessageEvent<RoomWorkerIn>) => {
  const m = e.data
  switch (m.type) {
    case 'probe':
      send({ type: 'probe', ok: canDrawHere(m.context) })
      break
    case 'init':
      if (m.canvas) canvas = m.canvas
      if (canvas) watch(canvas)
      gl?.dispose()
      gl = null
      try {
        if (!canvas) throw new Error('no canvas')
        gl = new RoomGL(canvas, m.setup, load, () => send({ type: 'uploaded' }))
      } catch (err) {
        console.warn('Room WebGL unavailable, using a flat image', err)
        send({ type: 'failed' })
      }
      break
    case 'image':
      imageFor(m.src).resolve(m.bitmap)
      break
    case 'size':
      gl?.resize(m.width, m.height)
      break
    case 'photo':
      gl?.photo(m.src).then(() => send({ type: 'photo', id: m.id }), () => {})
      break
    case 'frame':
      // always answer, so the page never waits on a frame that was not drawn
      gl?.draw(m.frame)
      send({ type: 'drawn' })
      break
    case 'dispose':
      gl?.dispose()
      gl = null
      break
  }
}
