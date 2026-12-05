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
 * The worker that draws on `canvas`, made with `create` the first time. `offscreen` is the
 * canvas to send it in the first message (transfer it); it is null when the worker already has
 * it. Throws, leaving the canvas untouched, if the canvas cannot be handed over.
 */
export function claimWorker(canvas: HTMLCanvasElement, owner: object, create: () => Worker) {
  const host = hosts.get(canvas)
  if (host) {
    if (host.dead) throw new Error('the worker for this canvas was shut down')
    window.clearTimeout(host.kill)
    host.owner = owner
    return { worker: host.worker, offscreen: null }
  }
  const worker = create()
  let offscreen: OffscreenCanvas
  try {
    offscreen = canvas.transferControlToOffscreen()
  } catch (err) {
    worker.terminate()
    throw err
  }
  hosts.set(canvas, { worker, owner, kill: 0, dead: false })
  return { worker, offscreen }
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
