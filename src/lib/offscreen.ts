// Handing a WebGL canvas to a worker (OffscreenCanvas), shared by the Room and the Brain.
// Their shaders are heavy, and on a slow GPU or with software WebGL each frame used to hold
// the page's main thread for as long as it took to draw, forever. Drawn in a worker, the
// same frames leave the page free for input, scrolling and the DOM labels.

let supported: boolean | undefined

/** True when a canvas can be handed to a worker and drawn there with WebGL. Checked once. */
export function offscreenWebGL(): boolean {
  if (supported !== undefined) return supported
  supported = false
  try {
    if (
      typeof Worker === 'function' &&
      typeof OffscreenCanvas === 'function' &&
      typeof createImageBitmap === 'function' &&
      'transferControlToOffscreen' in HTMLCanvasElement.prototype
    ) {
      const probe = new OffscreenCanvas(1, 1).getContext('webgl')
      supported = !!probe
      probe?.getExtension('WEBGL_lose_context')?.loseContext()
    }
  } catch {
    supported = false
  }
  return supported
}

/** A worker could not draw after all; later scenes draw on the page instead. */
export function offscreenFailed() {
  supported = false
}

/**
 * Worker side: whether this worker can make a `context` context on an OffscreenCanvas.
 * The page's check above is not enough on its own: some browsers (WebKit builds among them)
 * offer WebGL on an OffscreenCanvas on the page but not inside a worker.
 */
export function canDrawHere(context: 'webgl' | 'webgl2'): boolean {
  try {
    // Not lost on purpose afterwards: in Firefox that also broke the context the worker made
    // next for the real canvas. The 1x1 context goes away with the garbage.
    return !!new OffscreenCanvas(1, 1).getContext(context)
  } catch {
    return false
  }
}

/**
 * Asks a new worker whether it can draw with `context` itself (it answers a `probe` message
 * with canDrawHere). The canvas is only handed over after a yes, so on a no the page can still
 * draw on it as before. A no, or a worker that fails to start, also turns offscreenWebGL() off
 * for the rest of the visit.
 */
export function probeWorker(worker: Worker, context: 'webgl' | 'webgl2'): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      worker.removeEventListener('message', onMessage)
      worker.removeEventListener('error', onError)
      if (!ok) supported = false
      resolve(ok)
    }
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'probe') done(!!e.data.ok)
    }
    const onError = () => done(false)
    worker.addEventListener('message', onMessage)
    worker.addEventListener('error', onError)
    worker.postMessage({ type: 'probe', context })
  })
}

interface Host {
  worker: Worker
  owner: object | null
  kill: number
  dead: boolean
}

// A canvas can be handed over only once, so its worker stays with it. React can dispose a
// scene and start a new one on the same element in one go (StrictMode, or the reduced-motion
// setting changing); the new one takes the worker over. A worker nobody takes back within a
// tick is shut down.
const hosts = new WeakMap<HTMLCanvasElement, Host>()

/** True once `canvas` belongs to a worker; the page can no longer size or draw on it. */
export const handedOver = (canvas: HTMLCanvasElement) => hosts.has(canvas)

/**
 * Hands `canvas` to `worker` (after probeWorker said yes), for `owner` to draw with. Returns the
 * canvas to send in the worker's first message (transfer it). Throws, leaving the canvas
 * untouched, if it cannot be handed over.
 */
export function handOver(canvas: HTMLCanvasElement, worker: Worker, owner: object): OffscreenCanvas {
  const offscreen = canvas.transferControlToOffscreen()
  hosts.set(canvas, { worker, owner, kill: 0, dead: false })
  return offscreen
}

/** The worker that already has `canvas` (a scene restarted on the same element); `owner` takes it over. */
export function reclaimWorker(canvas: HTMLCanvasElement, owner: object): Worker {
  const host = hosts.get(canvas)
  if (!host || host.dead) throw new Error('the worker for this canvas was shut down')
  window.clearTimeout(host.kill)
  host.owner = owner
  return host.worker
}

/** True while `owner` is the one using the canvas's worker (a newer scene may have taken it). */
export const ownsWorker = (canvas: HTMLCanvasElement, owner: object) => hosts.get(canvas)?.owner === owner

/** `owner` is done with the worker; it is shut down unless a new owner claims it right away. */
export function releaseWorker(canvas: HTMLCanvasElement, owner: object) {
  const host = hosts.get(canvas)
  if (!host || host.owner !== owner) return
  host.owner = null
  host.kill = window.setTimeout(() => {
    if (host.owner) return
    host.dead = true
    host.worker.terminate()
  })
}
