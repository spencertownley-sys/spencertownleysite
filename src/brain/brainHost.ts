// Starts the Brain renderer for a canvas on the page. Where the browser can hand the canvas
// to a worker (OffscreenCanvas with WebGL, see lib/offscreen.ts), three.js runs there
// (brainWorker.ts), so its frames never block the main thread. Otherwise brainGL.ts is loaded
// and runs on the page, as before. Either way this side owns the DOM: the canvas size, the
// pointer, the tab's visibility, and the per-frame node positions for the labels.

import { claimWorker, handedOver, offscreenWebGL, ownsWorker, releaseWorker } from '../lib/offscreen'
import type { BrainGL } from './brainGL'
import type { BrainWorkerIn, BrainWorkerOut } from './brainWorker'
import { brainNodes, type FrameInfo } from './nodes'
import brainWorkerUrl from './brainWorker.ts?worker&url'

export interface BrainOptions {
  canvas: HTMLCanvasElement
  quality: 'high' | 'low'
  reducedMotion: boolean
  onFrame?: (f: FrameInfo) => void
}

/** The page-side controls of a running brain. */
export interface BrainHandle {
  setPaused(paused: boolean): void
  dispose(): void
}

interface Target {
  resize(width: number, height: number): void
  setPaused(paused: boolean): void
  pointer(kind: 'down' | 'move' | 'up', x: number): void
  setVisible(visible: boolean): void
  dispose(): void
}

/** Fetch the worker's code ahead of time (it carries three.js), so switching to the Brain is quick. */
export function warmBrainWorker() {
  if (!offscreenWebGL()) return
  fetch(brainWorkerUrl).catch(() => {})
}

class WorkerTarget implements Target {
  private worker: Worker
  constructor(private canvas: HTMLCanvasElement, init: Omit<Extract<BrainWorkerIn, { type: 'init' }>, 'type' | 'canvas'>, onFrame: (f: FrameInfo) => void) {
    const { worker, offscreen } = claimWorker(canvas, this, () => new Worker(brainWorkerUrl, { type: 'module', name: 'brain' }))
    this.worker = worker
    worker.onmessage = (e: MessageEvent<BrainWorkerOut>) => {
      if (e.data.type === 'frame') onFrame(e.data.frame)
    }
    if (offscreen) this.post({ type: 'init', canvas: offscreen, ...init }, [offscreen])
    else this.post({ type: 'init', ...init })
  }
  private post(m: BrainWorkerIn, transfer: Transferable[] = []) {
    this.worker.postMessage(m, transfer)
  }
  resize(width: number, height: number) {
    this.post({ type: 'size', width, height })
  }
  setPaused(paused: boolean) {
    this.post({ type: 'paused', paused })
  }
  pointer(kind: 'down' | 'move' | 'up', x: number) {
    this.post({ type: 'pointer', kind, x })
  }
  setVisible(visible: boolean) {
    this.post({ type: 'visible', visible })
  }
  dispose() {
    if (!ownsWorker(this.canvas, this)) return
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

  if (handedOver(canvas) || offscreenWebGL()) {
    try {
      target = new WorkerTarget(
        canvas,
        { dpr: window.devicePixelRatio || 1, ...size(), quality: opts.quality, reducedMotion: opts.reducedMotion, visible: visible() },
        onFrame,
      )
    } catch (err) {
      if (!handedOver(canvas)) console.warn('Brain worker unavailable, drawing on the page', err)
    }
  }
  if (!target && !handedOver(canvas)) {
    // no worker: load the renderer and run it here
    import('./brainGL').then(
      ({ BrainGL }) => {
        if (disposed) return
        let gl: BrainGL
        try {
          gl = new BrainGL({ canvas, dpr: window.devicePixelRatio || 1, ...size(), nodes: brainNodes, quality: opts.quality, reducedMotion: opts.reducedMotion, onFrame })
        } catch (err) {
          console.warn('WebGL brain could not start', err)
          return
        }
        gl.setVisible(visible())
        if (paused) gl.setPaused(true)
        target = gl
      },
      (err) => console.warn('WebGL brain could not load', err),
    )
  }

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
