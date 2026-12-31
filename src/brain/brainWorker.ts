// Runs the Brain renderer (brainGL.ts, three.js with bloom) off the page's main thread, on
// the OffscreenCanvas that brainHost.ts hands over. The page forwards the size, pointer and
// visibility; the worker sends back where the nodes are after each frame for the labels.

import { canDrawHere } from '../lib/offscreen'
import { BrainGL } from './brainGL'
import { brainNodes, type FrameInfo } from './nodes'

export type BrainWorkerIn =
  /** Asked before the canvas is handed over: can this worker draw with WebGL? */
  | { type: 'probe'; context: 'webgl' | 'webgl2' }
  | { type: 'init'; canvas?: OffscreenCanvas; dpr: number; width: number; height: number; quality: 'high' | 'low'; reducedMotion: boolean; visible: boolean }
  | { type: 'size'; width: number; height: number }
  | { type: 'paused'; paused: boolean }
  | { type: 'turn'; id: string }
  | { type: 'pointer'; kind: 'down' | 'move' | 'up'; x: number }
  | { type: 'visible'; visible: boolean }
  | { type: 'dispose' }

export type BrainWorkerOut = { type: 'probe'; ok: boolean } | { type: 'frame'; frame: FrameInfo } | { type: 'failed' }

// The same OffscreenCanvas stays with this worker for its whole life (see lib/offscreen.ts).
let canvas: OffscreenCanvas | null = null
let brain: BrainGL | null = null
const send = (m: BrainWorkerOut) => postMessage(m)

onmessage = (e: MessageEvent<BrainWorkerIn>) => {
  const m = e.data
  switch (m.type) {
    case 'probe':
      send({ type: 'probe', ok: canDrawHere(m.context) })
      break
    case 'init':
      if (m.canvas) canvas = m.canvas
      brain?.dispose()
      brain = null
      try {
        if (!canvas) throw new Error('no canvas')
        brain = new BrainGL({
          canvas,
          dpr: m.dpr,
          width: m.width,
          height: m.height,
          nodes: brainNodes,
          quality: m.quality,
          reducedMotion: m.reducedMotion,
          onFrame: (frame) => send({ type: 'frame', frame }),
        })
        brain.setVisible(m.visible)
      } catch (err) {
        console.warn('WebGL brain could not start', err)
        send({ type: 'failed' })
      }
      break
    case 'size':
      brain?.resize(m.width, m.height)
      break
    case 'paused':
      brain?.setPaused(m.paused)
      break
    case 'turn':
      brain?.turnTo(m.id)
      break
    case 'pointer':
      brain?.pointer(m.kind, m.x)
      break
    case 'visible':
      brain?.setVisible(m.visible)
      break
    case 'dispose':
      brain?.dispose()
      brain = null
      break
  }
}
