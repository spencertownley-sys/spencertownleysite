// Picks where the Room's shader runs. Where the browser can hand a canvas to a worker
// (OffscreenCanvas with WebGL, see lib/offscreen.ts), it draws there, so a slow GPU or
// software WebGL never blocks the main thread. Otherwise it draws on the page's canvas as before. Both use the same renderer (roomGL.ts), so the
// picture is the same either way.

import { RoomGL, roomImages, type RoomFrame, type RoomGLSetup } from './roomGL'
import { handedOver, handOver, offscreenFailed, offscreenWebGL, ownsWorker, probeWorker, reclaimWorker, releaseWorker } from '../lib/offscreen'
import type { RoomWorkerIn, RoomWorkerOut } from './roomWorker'
import { SASQUATCH, WINDOW_MASK } from './windowLife'

export interface RoomRenderer {
  /** Drawing buffer size in device pixels. */
  resize(width: number, height: number): void
  /** Resolves once the photo is uploaded and can be drawn. */
  photo(src: string): Promise<void>
  draw(frame: RoomFrame): void
  /** True when there is no need to redraw a still frame every frame (it draws in a worker). */
  readonly keepsFrame: boolean
  dispose(): void
}

export interface RendererEvents {
  /** A texture arrived (a frame drawn before it may need redrawing). */
  onUpload: () => void
  /** The renderer stopped working after it started (the worker could not set up WebGL). */
  onFail: () => void
  /** The GPU dropped the WebGL context and gave it back: everything must be set up again. */
  onRestore: () => void
}


/** The page's own canvas, drawn on the main thread, with <img> decoding as before. */
class LocalRenderer implements RoomRenderer {
  private gl: RoomGL
  readonly keepsFrame = false
  private lost = (e: Event) => {
    e.preventDefault()
    this.gl.contextLost()
  }
  private restored: () => void
  constructor(private canvas: HTMLCanvasElement, setup: RoomGLSetup, ev: RendererEvents) {
    // cancel a context loss so the context can come back, then set the scene up again
    this.restored = () => ev.onRestore()
    canvas.addEventListener('webglcontextlost', this.lost)
    canvas.addEventListener('webglcontextrestored', this.restored)
    const load = (src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image()
        img.decoding = 'async'
        img.onload = () => resolve(img)
        img.onerror = reject
        img.src = src
      })
    this.gl = new RoomGL(canvas, setup, load, ev.onUpload)
  }
  resize(width: number, height: number) {
    this.gl.resize(width, height)
  }
  photo(src: string) {
    return this.gl.photo(src)
  }
  draw(frame: RoomFrame) {
    this.gl.draw(frame)
  }
  dispose() {
    this.canvas.removeEventListener('webglcontextlost', this.lost)
    this.canvas.removeEventListener('webglcontextrestored', this.restored)
    this.gl.dispose()
  }
}

class WorkerRenderer implements RoomRenderer {
  private busy = false
  private pending: RoomFrame | null = null
  private waits = new Map<number, () => void>()
  /** Photos asked for and not yet uploaded, by request id. */
  private asked = new Map<number, string>()
  private nextId = 0
  private worker: Worker | null
  /** Messages held back while the worker is asked whether it can draw (see probeWorker). */
  private queue: { m: RoomWorkerIn; transfer: Transferable[] }[] | null = null
  /** The page's own renderer, used when the worker turned out unable to draw. */
  private local: RoomRenderer | null = null
  private size: [number, number] | null = null
  private disposed = false
  private lifeTimer = 0

  get keepsFrame() {
    return !this.local
  }

  constructor(private canvas: HTMLCanvasElement, private setup: RoomGLSetup, private ev: RendererEvents) {
    if (handedOver(canvas)) {
      // a new scene on a canvas the worker already has (React remounted it)
      this.worker = reclaimWorker(canvas, this)
      this.listen(this.worker)
      this.post({ type: 'init', setup })
    } else {
      const worker = new Worker(new URL('./roomWorker.ts', import.meta.url), { type: 'module', name: 'room' })
      this.worker = worker
      this.queue = []
      this.listen(worker)
      probeWorker(worker, 'webgl').then((ok) => this.probed(worker, ok))
    }
    // The depth map and the chair are needed for the first frame; the window's mask and the
    // sasquatch only once the room has settled, so they wait and leave the network to the photo.
    const lifeImages = new Set<string>([WINDOW_MASK.src, SASQUATCH.src])
    const later: { src: string; alpha: boolean }[] = []
    for (const img of roomImages(setup)) {
      if (lifeImages.has(img.src)) later.push(img)
      else this.load(img.src, img.alpha)
    }
    if (later.length) {
      this.lifeTimer = window.setTimeout(() => {
        if (!this.disposed) for (const { src, alpha } of later) this.load(src, alpha)
      }, 4000)
    }
  }

  private listen(worker: Worker) {
    worker.onmessage = (e: MessageEvent<RoomWorkerOut>) => this.receive(e.data)
    // (while it is being asked, probeWorker handles a worker that fails to start)
    worker.onerror = () => {
      if (!this.queue && !this.local) this.failed()
    }
  }

  /** The worker answered: hand it the canvas, or draw on the page if it cannot draw. */
  private probed(worker: Worker, ok: boolean) {
    const queue = this.queue ?? []
    this.queue = null
    let offscreen: OffscreenCanvas | null = null
    if (ok && !this.disposed) {
      try {
        offscreen = handOver(this.canvas, worker, this)
      } catch (err) {
        console.warn('Room worker unavailable, drawing on the page', err)
      }
    }
    if (!offscreen) {
      for (const q of queue) for (const t of q.transfer) (t as ImageBitmap).close?.()
      worker.terminate()
      this.worker = null
      if (!this.disposed) this.drawHere()
      return
    }
    worker.postMessage({ type: 'init', canvas: offscreen, setup: this.setup } satisfies RoomWorkerIn, [offscreen])
    for (const q of queue) worker.postMessage(q.m, q.transfer)
  }

  /** Draw on the page's canvas instead, exactly as browsers without OffscreenCanvas do. */
  private drawHere() {
    this.busy = false
    this.pending = null
    try {
      this.local = new LocalRenderer(this.canvas, this.setup, this.ev)
    } catch (err) {
      if (!(err instanceof Error && err.message === 'webgl')) console.warn('Room WebGL unavailable, using a flat image', err)
      this.ev.onFail()
      return
    }
    if (this.size) this.local.resize(...this.size)
    for (const [id, src] of this.asked) this.local.photo(src).then(() => this.settle(id), () => {})
  }

  /** The worker had the canvas but could not draw on it. */
  private failed() {
    offscreenFailed()
    this.ev.onFail()
  }

  /**
   * Loads an image here, with an <img> as before (same moment, same low priority, so it never
   * competes with the page's text, fonts and code), and hands it to the worker as an
   * ImageBitmap with the options texImage2D would apply to the <img>.
   */
  private load(src: string, alpha: boolean) {
    const img = new Image()
    img.decoding = 'async'
    img.src = src
    // decode() loads and decodes off the main thread; making the bitmap from the raw image
    // instead decoded it on the page and blocked input for 200 to 400 ms on phones
    img
      .decode()
      .then(() => createImageBitmap(img, { premultiplyAlpha: alpha ? 'premultiply' : 'none', colorSpaceConversion: 'default' }))
      .catch(() => null)
      .then((bitmap) => {
        // drawing on the page after all: it loads its own images
        if (!this.worker) return bitmap?.close()
        this.post({ type: 'image', src, bitmap }, bitmap ? [bitmap] : [])
      })
  }

  private post(m: RoomWorkerIn, transfer: Transferable[] = []) {
    if (this.queue) this.queue.push({ m, transfer })
    else this.worker?.postMessage(m, transfer)
  }

  private settle(id: number) {
    this.waits.get(id)?.()
    this.waits.delete(id)
    this.asked.delete(id)
  }

  private receive(m: RoomWorkerOut) {
    switch (m.type) {
      case 'drawn': {
        this.busy = false
        const next = this.pending
        this.pending = null
        if (next) this.draw(next)
        break
      }
      case 'uploaded':
        this.ev.onUpload()
        break
      case 'photo':
        this.settle(m.id)
        break
      case 'failed':
        this.failed()
        break
      case 'restored':
        if (!this.disposed) this.ev.onRestore()
        break
    }
  }

  resize(width: number, height: number) {
    this.size = [width, height]
    if (this.local) this.local.resize(width, height)
    else this.post({ type: 'size', width, height })
  }

  photo(src: string) {
    if (this.local) return this.local.photo(src)
    const id = ++this.nextId
    this.asked.set(id, src)
    this.post({ type: 'photo', src, id })
    this.load(src, false)
    return new Promise<void>((resolve) => this.waits.set(id, resolve))
  }

  /** Only one frame is in flight; while the worker is busy, the newest frame waits and older ones are dropped. */
  draw(frame: RoomFrame) {
    if (this.local) return this.local.draw(frame)
    if (this.busy) {
      this.pending = frame
      return
    }
    this.busy = true
    this.post({ type: 'frame', frame })
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    window.clearTimeout(this.lifeTimer)
    if (this.local) return this.local.dispose()
    // still being asked: probed() stops the worker
    if (this.queue || !this.worker || !ownsWorker(this.canvas, this)) return
    this.post({ type: 'dispose' })
    releaseWorker(this.canvas, this)
  }
}

/** A renderer for `canvas`, or null when there is no WebGL (the caller pans a flat image instead). */
export function createRenderer(canvas: HTMLCanvasElement, setup: RoomGLSetup, ev: RendererEvents): RoomRenderer | null {
  if (handedOver(canvas) || offscreenWebGL()) {
    try {
      return new WorkerRenderer(canvas, setup, ev)
    } catch (err) {
      // a canvas that was not handed over can still be drawn on here
      if (handedOver(canvas)) return null
      console.warn('Room worker unavailable, drawing on the page', err)
    }
  }
  try {
    return new LocalRenderer(canvas, setup, ev)
  } catch (err) {
    // no context at all is the plain no-WebGL case; anything else is worth a note
    if (!(err instanceof Error && err.message === 'webgl')) console.warn('Room WebGL unavailable, using a flat image', err)
    return null
  }
}
