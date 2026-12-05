// Picks where the Room's shader runs. Where the browser can hand a canvas to a worker
// (OffscreenCanvas with WebGL, see lib/offscreen.ts), it draws there, so a slow GPU or
// software WebGL never blocks the main thread. Otherwise it draws on the page's canvas as before. Both use the same renderer (roomGL.ts), so the
// picture is the same either way.

import { RoomGL, roomImages, type RoomFrame, type RoomGLSetup } from './roomGL'
import { claimWorker, handedOver, offscreenWebGL, ownsWorker, releaseWorker } from '../lib/offscreen'
import type { RoomWorkerIn, RoomWorkerOut } from './roomWorker'

export interface RoomRenderer {
  /** Drawing buffer size in device pixels. */
  resize(width: number, height: number): void
  /** Resolves once the photo is uploaded and can be drawn. */
  photo(src: string): Promise<void>
  draw(frame: RoomFrame): void
  dispose(): void
}

export interface RendererEvents {
  /** A texture arrived (a frame drawn before it may need redrawing). */
  onUpload: () => void
  /** The renderer stopped working after it started (the worker could not set up WebGL). */
  onFail: () => void
}


/** The page's own canvas, drawn on the main thread, with <img> decoding as before. */
class LocalRenderer implements RoomRenderer {
  private gl: RoomGL
  constructor(canvas: HTMLCanvasElement, setup: RoomGLSetup, ev: RendererEvents) {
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
    this.gl.dispose()
  }
}

class WorkerRenderer implements RoomRenderer {
  private busy = false
  private pending: RoomFrame | null = null
  private waits = new Map<number, () => void>()
  private nextId = 0
  private worker: Worker

  constructor(private canvas: HTMLCanvasElement, setup: RoomGLSetup, private ev: RendererEvents) {
    const { worker, offscreen } = claimWorker(canvas, this, () => new Worker(new URL('./roomWorker.ts', import.meta.url), { type: 'module', name: 'room' }))
    this.worker = worker
    if (offscreen) this.post({ type: 'init', canvas: offscreen, setup }, [offscreen])
    else this.post({ type: 'init', setup })
    worker.onmessage = (e: MessageEvent<RoomWorkerOut>) => this.receive(e.data)
    worker.onerror = () => this.ev.onFail()
    for (const { src, alpha } of roomImages(setup)) this.load(src, alpha)
  }

  /**
   * Loads an image here, with an <img> as before (same moment, same low priority, so it never
   * competes with the page's text, fonts and code), and hands it to the worker as an
   * ImageBitmap with the options texImage2D would apply to the <img>.
   */
  private load(src: string, alpha: boolean) {
    const img = new Image()
    img.decoding = 'async'
    new Promise<void>((resolve, reject) => {
      img.onload = () => resolve()
      img.onerror = reject
      img.src = src
    })
      .then(() => createImageBitmap(img, { premultiplyAlpha: alpha ? 'premultiply' : 'none', colorSpaceConversion: 'default' }))
      .catch(() => null)
      .then((bitmap) => this.post({ type: 'image', src, bitmap }, bitmap ? [bitmap] : []))
  }

  private post(m: RoomWorkerIn, transfer: Transferable[] = []) {
    this.worker.postMessage(m, transfer)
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
        this.waits.get(m.id)?.()
        this.waits.delete(m.id)
        break
      case 'failed':
        this.ev.onFail()
        break
    }
  }

  resize(width: number, height: number) {
    this.post({ type: 'size', width, height })
  }

  photo(src: string) {
    const id = ++this.nextId
    this.post({ type: 'photo', src, id })
    this.load(src, false)
    return new Promise<void>((resolve) => this.waits.set(id, resolve))
  }

  /** Only one frame is in flight; while the worker is busy, the newest frame waits and older ones are dropped. */
  draw(frame: RoomFrame) {
    if (this.busy) {
      this.pending = frame
      return
    }
    this.busy = true
    this.post({ type: 'frame', frame })
  }

  dispose() {
    if (!ownsWorker(this.canvas, this)) return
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
