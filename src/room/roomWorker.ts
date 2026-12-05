// Runs the Room's renderer (roomGL.ts) off the page's main thread, on the OffscreenCanvas
// that roomView.ts hands over. The page sends the camera for each frame; the shader's work
// then happens here, so slow GPUs (and software WebGL) cannot block scrolling, input or
// the hotspots. Messages are described by RoomWorkerIn / RoomWorkerOut.

import { RoomGL, type RoomFrame, type RoomGLSetup } from './roomGL'

export type RoomWorkerIn =
  | { type: 'init'; canvas?: OffscreenCanvas; setup: RoomGLSetup }
  | { type: 'size'; width: number; height: number }
  | { type: 'photo'; src: string; id: number }
  /** An image's bytes, fetched by the page (null if that failed). */
  | { type: 'blob'; src: string; blob: Blob | null }
  | { type: 'frame'; frame: RoomFrame }
  | { type: 'dispose' }

export type RoomWorkerOut =
  | { type: 'failed' }
  | { type: 'uploaded' }
  | { type: 'photo'; id: number }
  | { type: 'drawn' }

// The same OffscreenCanvas stays with this worker for its whole life: a canvas can only be
// transferred once, so a new RoomView on the same element (React remounting it) reuses the worker.
let canvas: OffscreenCanvas | null = null
let gl: RoomGL | null = null
const send = (m: RoomWorkerOut) => postMessage(m)

// The page fetches every image itself, as soon as it knows it needs it (as it did before the
// worker), and passes the bytes on; the worker would otherwise only start once its own script
// had loaded. Here they are decoded, with the options texImage2D applies to an <img>.
const blobs = new Map<string, { promise: Promise<Blob | null>; resolve: (b: Blob | null) => void }>()
const blobFor = (src: string) => {
  let entry = blobs.get(src)
  if (!entry) {
    let resolve!: (b: Blob | null) => void
    const promise = new Promise<Blob | null>((r) => (resolve = r))
    entry = { promise, resolve }
    blobs.set(src, entry)
  }
  return entry
}
const load = async (src: string, alpha: boolean) => {
  const blob = await blobFor(src).promise
  if (!blob) throw new Error(`could not load ${src}`)
  return createImageBitmap(blob, { premultiplyAlpha: alpha ? 'premultiply' : 'none', colorSpaceConversion: 'default' })
}

onmessage = (e: MessageEvent<RoomWorkerIn>) => {
  const m = e.data
  switch (m.type) {
    case 'init':
      if (m.canvas) canvas = m.canvas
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
    case 'blob':
      blobFor(m.src).resolve(m.blob)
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
