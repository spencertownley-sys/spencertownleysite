// Starts the Brain renderer for a canvas on the page. Where the browser can hand the canvas
// to a worker (OffscreenCanvas with WebGL, see lib/offscreen.ts), three.js runs there
// (brainWorker.ts), so its frames never block the main thread. Otherwise brainGL.ts is loaded
// and runs on the page, as before. Either way this side owns the DOM: the canvas size, the
// pointer, the tab's visibility, and the per-frame node positions for the labels.

import { handedOver, handOver, offscreenFailed, offscreenWebGL, ownsWorker, probeWorker, reclaimWorker, releaseWorker } from '../lib/offscreen'
import type { BrainGL } from './brainGL'
import type { BrainWorkerIn, BrainWorkerOut } from './brainWorker'
import { brainNodes, type FrameInfo } from './nodes'
import brainWorkerUrl from './brainWorker.ts?worker&url'

export interface BrainOptions {
  canvas: HTMLCanvasElement
  quality: 'high' | 'low'
  reducedMotion: boolean
  onFrame?: (f: FrameInfo) => void
  /** WebGL turned out unusable once the brain started; show the artwork instead. */
  onFail?: () => void
}

/** The page-side controls of a running brain. */
export interface BrainHandle {
  setPaused(paused: boolean): void
  /** Turn a node on the far side to face the visitor. */
  turnTo(id: string): void
  dispose(): void
}

interface Target {
  resize(width: number, height: number): void
  setPaused(paused: boolean): void
  turnTo(id: string): void
  pointer(kind: 'down' | 'move' | 'up', x: number): void
  setVisible(visible: boolean): void
  dispose(): void
}

// Firefox draws the brain on the page, as before the worker. In testing (Firefox 155) the brain
// drawn in a worker on the full-size canvas never showed: the frames were drawn (read back
// fine) but not presented, and the worker's requestAnimationFrame stalled, with no error to
// catch. The small phone-layout brain and the Room (whose frames the page drives) were fine.
const workerBrain = () => offscreenWebGL() && !/\bFirefox\//.test(navigator.userAgent)

/** Fetch the worker's code ahead of time (it carries three.js), so switching to the Brain is quick. */
export function warmBrainWorker() {
  if (!workerBrain()) return
  fetch(brainWorkerUrl).catch(() => {})
}

type Init = Omit<Extract<BrainWorkerIn, { type: 'init' }>, 'type' | 'canvas'>

class WorkerTarget implements Target {
  private worker: Worker | null
  /** Messages held back while the worker is asked whether it can draw (see probeWorker). */
  private queue: BrainWorkerIn[] | null = null
  private disposed = false
  /**
   * `init` gives the settings at the moment the worker starts drawing. `refused` runs if a new
   * worker cannot draw (the canvas is untouched, so the page can); `failed` if it had the
   * canvas and could not draw on it.
   */
  constructor(
    private canvas: HTMLCanvasElement,
    init: () => Init,
    onFrame: (f: FrameInfo) => void,
    refused: () => void,
    failed: () => void,
  ) {
    const listen = (worker: Worker) => {
      worker.onmessage = (e: MessageEvent<BrainWorkerOut>) => {
        if (e.data.type === 'frame') onFrame(e.data.frame)
        else if (e.data.type === 'failed') failed()
      }
    }
    if (handedOver(canvas)) {
      // a new brain on a canvas the worker already has (React remounted it)
      this.worker = reclaimWorker(canvas, this)
      listen(this.worker)
      this.post({ type: 'init', ...init() })
      return
    }
    const worker = new Worker(brainWorkerUrl, { type: 'module', name: 'brain' })
    this.worker = worker
    this.queue = []
    listen(worker)
    probeWorker(worker, 'webgl2').then((ok) => {
      const queue = this.queue ?? []
      this.queue = null
      let offscreen: OffscreenCanvas | null = null
      if (ok && !this.disposed) {
        try {
          offscreen = handOver(canvas, worker, this)
        } catch (err) {
          console.warn('Brain worker unavailable, drawing on the page', err)
        }
      }
      if (!offscreen) {
        worker.terminate()
        this.worker = null
        if (!this.disposed) refused()
        return
      }
      worker.postMessage({ type: 'init', canvas: offscreen, ...init() } satisfies BrainWorkerIn, [offscreen])
      for (const m of queue) worker.postMessage(m)
    })
  }
  private post(m: BrainWorkerIn) {
    if (this.queue) this.queue.push(m)
    else this.worker?.postMessage(m)
  }
  resize(width: number, height: number) {
    this.post({ type: 'size', width, height })
  }
  setPaused(paused: boolean) {
    this.post({ type: 'paused', paused })
  }
  turnTo(id: string) {
    this.post({ type: 'turn', id })
  }
  pointer(kind: 'down' | 'move' | 'up', x: number) {
    this.post({ type: 'pointer', kind, x })
  }
  setVisible(visible: boolean) {
    this.post({ type: 'visible', visible })
  }
  dispose() {
    if (this.disposed) return
    this.disposed = true
    // still being asked: the answer stops the worker
    if (this.queue || !this.worker || !ownsWorker(this.canvas, this)) return
    this.post({ type: 'dispose' })
    releaseWorker(this.canvas, this)
  }
}

/** Starts the brain on `canvas`. Without WebGL the canvas stays blank (the caller shows the artwork instead). */
export function startBrain(opts: BrainOptions): BrainHandle {
  const { canvas } = opts
  const size = () => ({ width: canvas.clientWidth || 1, height: canvas.clientHeight || 1 })
  const visible = () => document.visibilityState !== 'hidden'
  const onFrame = (f: FrameInfo) => opts.onFrame?.(f)
  let target: Target | null = null
  let disposed = false
  let paused = false
  let dragging = false

  // WebGL could not be used after all: show the artwork instead
  const fail = () => {
    if (disposed) return
    target?.dispose()
    target = null
    opts.onFail?.()
  }

  // no worker: load the renderer and run it here
  const drawHere = () =>
    import('./brainGL').then(
      ({ BrainGL }) => {
        if (disposed) return
        let gl: BrainGL
        try {
          gl = new BrainGL({ canvas, dpr: window.devicePixelRatio || 1, ...size(), nodes: brainNodes, quality: opts.quality, reducedMotion: opts.reducedMotion, onFrame })
        } catch (err) {
          console.warn('WebGL brain could not start', err)
          fail()
          return
        }
        gl.setVisible(visible())
        if (paused) gl.setPaused(true)
        target = gl
      },
      (err) => console.warn('WebGL brain could not load', err),
    )

  if (handedOver(canvas) || workerBrain()) {
    try {
      target = new WorkerTarget(
        canvas,
        () => ({ dpr: window.devicePixelRatio || 1, ...size(), quality: opts.quality, reducedMotion: opts.reducedMotion, visible: visible() }),
        onFrame,
        () => {
          target = null
          drawHere()
        },
        () => {
          offscreenFailed()
          fail()
        },
      )
    } catch (err) {
      if (!handedOver(canvas)) console.warn('Brain worker unavailable, drawing on the page', err)
    }
  }
  if (!target && !handedOver(canvas)) drawHere()

  const ro = new ResizeObserver(() => {
    const s = size()
    target?.resize(s.width, s.height)
  })
  ro.observe(canvas)
  const onDown = (e: PointerEvent) => {
    dragging = true
    canvas.setPointerCapture?.(e.pointerId)
    target?.pointer('down', e.clientX)
  }
  const onMove = (e: PointerEvent) => {
    if (dragging) target?.pointer('move', e.clientX)
  }
  const onUp = (e: PointerEvent) => {
    dragging = false
    target?.pointer('up', e.clientX)
  }
  const onVisibility = () => target?.setVisible(visible())
  canvas.addEventListener('pointerdown', onDown)
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  document.addEventListener('visibilitychange', onVisibility)

  return {
    setPaused(p: boolean) {
      paused = p
      target?.setPaused(p)
    },
    turnTo(id: string) {
      target?.turnTo(id)
    },
    dispose() {
      disposed = true
      ro.disconnect()
      canvas.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      document.removeEventListener('visibilitychange', onVisibility)
      target?.dispose()
      target = null
    },
  }
}
