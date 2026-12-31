// The photoreal Room: one wide photograph plus a depth map, rendered with a small
// WebGL shader so the camera can drift slowly through the space with real parallax
// (near things slide past faster than the far wall). The chair is a separate cut-out
// layer drawn at its own depth, so it moves as one solid piece instead of smearing
// into the rug behind it. Hotspots and hover zones are projected with the same math,
// so they stay pinned to the objects. Without WebGL it falls back to a plain panning image.
// The view out the window has a little life of its own (see windowLife.ts).
// This file is the camera, the input and the clock. The drawing itself (roomGL.ts) runs in a
// worker on an OffscreenCanvas where the browser allows it (see roomRenderer.ts), so the
// shader never blocks the page's main thread; otherwise it draws on this canvas directly.

import { FOCUS_DEPTH, type RoomFrame } from './roomGL'
import { handedOver } from '../lib/offscreen'
import { COMPACT_QUERY } from '../lib/hooks'
import { cssLength } from '../lib/cssLength'
import { createRenderer, type RoomRenderer } from './roomRenderer'

export interface Spot {
  id: string
  /** Position in the photo, 0..1. */
  x: number
  y: number
  /** Relative nearness from the depth map, 0 (far) .. 1 (near). */
  depth: number
}

export interface Zone {
  id: string
  /** Rectangle in the photo, 0..1. */
  x: number
  y: number
  w: number
  h: number
  depth: number
}

export interface ProjectedSpot {
  id: string
  x: number
  y: number
  /** 0 when off screen, 1 when comfortably inside it. */
  inView: number
}

export interface ProjectedZone {
  id: string
  x: number
  y: number
  w: number
  h: number
}

/** The zoom's progress (0 in the room, 1 fully in) and where the zoom target's screen is right now. */
export interface FocusFrame {
  value: number
  screen: { x: number; y: number; w: number; h: number } | null
}

export interface Cutout {
  src: string
  /** Where the cut-out sits in the photo, 0..1. */
  rect: { x: number; y: number; w: number; h: number }
  depth: number
}

export interface RoomViewOptions {
  canvas: HTMLCanvasElement
  fallback: HTMLImageElement
  /** Photo for the WebGL view (without the cut-out). */
  sources: { width: number; src: string }[]
  /** Complete photo for the no-WebGL fallback. */
  flatSources: { width: number; src: string }[]
  depthSrc: string
  cutout?: Cutout
  aspect: number
  spots: Spot[]
  zones?: Zone[]
  interactive: boolean
  reducedMotion: boolean
  /** Open on the whole room, then ease in and start drifting. */
  intro: boolean
  onFrame?: (spots: ProjectedSpot[], zones: ProjectedZone[], focus: FocusFrame) => void
  onReady?: () => void
  /** WebGL turned out unusable (the worker or the page could not draw): show the flat photo. */
  onFlat?: () => void
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
const ease = (t: number) => t * t * (3 - 2 * t)
/** The inverse of `ease` (smoothstep), so a target position can be turned back into a path position. */
const easeInv = (y: number) => 0.5 - Math.sin(Math.asin(clamp(1 - 2 * y, -1, 1)) / 3)
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

/** A CSS-style cubic-bezier easing (x1, y1, x2, y2), solved for x with a few Newton steps. */
function cubicBezier(x1: number, y1: number, x2: number, y2: number) {
  const bez = (t: number, a: number, b: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3
  const slope = (t: number, a: number, b: number) => 3 * a * (1 - t) ** 2 + 6 * (b - a) * t * (1 - t) + 3 * (1 - b) * t * t
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let t = x
    for (let i = 0; i < 6; i++) {
      const d = slope(t, x1, x2)
      if (Math.abs(d) < 1e-6) break
      t = clamp(t - (bez(t, x1, x2) - x) / d, 0, 1)
    }
    return bez(t, y1, y2)
  }
}

// Flying into the laptop or the TV: gets going right away, no lurch in the middle, and a long soft landing.
const flyEase = cubicBezier(0.35, 0.1, 0.3, 1)

interface Cam {
  cx: number
  cy: number
  size: { x: number; y: number }
  shiftX: number
  shiftY: number
  dolly: number
}

export class RoomView {
  private o: RoomViewOptions
  /** Draws the photo with WebGL (in a worker where possible); null for the flat fallback. */
  private gl: RoomRenderer | null = null
  /** Seconds of life outside the window; it holds still while the camera is zoomed all the way in. */
  private lifeTime = 0
  private raf = 0
  private last = 0
  private time = 0
  private ready = false
  private readyAt = -1
  private disposed = false
  private ro: ResizeObserver
  private io: IntersectionObserver | null = null
  /** False while the phone list's hero is scrolled out of view; nothing runs then. */
  private onScreen = true
  private w = 1
  private h = 1
  private dpr = 1
  private loadedWidth = 0

  // path position along the room (0 = left end, 1 = right end); u eases toward goal
  private u = 0.5
  private goal = 0.5
  private dir = -1
  private paused = false
  private covered = false
  private dragging = false
  private dragX = 0
  private dragY = 0
  /** How far (px) the current or last drag has moved, so a swipe that starts on a hotspot does not open it. */
  private dragDist = 0
  // up and down within the room (0 = top, 1 = bottom of the room the camera can reach); v eases toward vGoal
  private v = 0.5
  private vGoal = 0.5
  /** Room the top and bottom bars take over the scene, so a hotspot under them counts as off screen. */
  private barTop = 0
  private barBottom = 0
  private idleUntil = 0
  private mx = 0
  private my = 0
  private smx = 0
  private smy = 0

  // zoom into a rectangle of the photo (the laptop screen)
  private focusRect: { x: number; y: number; w: number; h: number } | null = null
  private focusFrom = 0
  private focusTo = 0
  private focusStart = 0
  private focusDur = 1
  private focusDone: (() => void) | null = null
  private focusVal = 0
  private focusSharp = false
  private focusFit: ((w: number, h: number) => { x: number; y: number; w: number; h: number }) | null = null
  /** A screen inside the focus rect (the TV glass) that overlays follow while the camera flies. */
  private focusScreen: { rect: { x: number; y: number; w: number; h: number }; depth: number } | null = null
  /** Everything the last drawn frame depended on; a still camera repeats it (see tick). */
  private drawnKey = ''
  private drawnAt = 0
  /** Bumped on every texture upload, so a sharper photo arriving mid-zoom gets drawn. */
  private uploads = 0
  /** Drawing buffer size in device pixels. */
  private pxW = 0
  private pxH = 0

  constructor(o: RoomViewOptions) {
    this.o = o
    this.gl = this.makeRenderer()
    if (!this.gl) o.onFlat?.()
    const box = o.canvas.parentElement ?? o.canvas
    this.ro = new ResizeObserver(() => this.resize())
    this.ro.observe(box)
    // The full scene always fills the screen; the phone list's hero can be scrolled away.
    if (!o.interactive && typeof IntersectionObserver === 'function') {
      this.io = new IntersectionObserver((entries) => {
        const seen = entries[entries.length - 1].isIntersecting
        if (seen === this.onScreen) return
        this.onScreen = seen
        if (seen) this.restart()
      })
      this.io.observe(box)
    }
    this.resize()
    if (o.interactive) {
      o.canvas.addEventListener('pointerdown', this.onDown)
      window.addEventListener('pointermove', this.onMove)
      window.addEventListener('pointerup', this.onUp)
      window.addEventListener('pointercancel', this.onUp)
      o.canvas.addEventListener('wheel', this.onWheel, { passive: true })
    }
    document.addEventListener('visibilitychange', this.onVisibility)
    this.raf = requestAnimationFrame(this.tick)
  }

  get webgl() {
    return !!this.gl
  }

  setPaused(p: boolean) {
    this.paused = p
  }

  /** While a panel covers the room, its clock stops: the camera holds still and no new frames are drawn. */
  setCovered(c: boolean) {
    this.covered = c
  }

  /** How far the last drag moved, in px. */
  get dragMoved() {
    return this.dragDist
  }

  /** Bring a point of the photo (a hotspot that got keyboard focus) to the middle of the view. */
  reveal(x: number, y: number) {
    if (this.focusVal > 0) return
    const size = this.viewSize(this.zoom())
    const minX = size.x / 2 + 0.012
    const maxX = 1 - size.x / 2 - 0.012
    if (maxX > minX) this.goal = easeInv(clamp((x - minX) / (maxX - minX), 0, 1))
    const minY = size.y / 2 + 0.01
    const maxY = 1 - size.y / 2 - 0.01
    if (maxY > minY) this.vGoal = clamp((y - minY) / (maxY - minY), 0, 1)
    this.idleUntil = performance.now() + 6000
    this.skipIntro()
  }

  /** Move along the room, for keyboard control. */
  nudge(amount: number) {
    this.goal = clamp(this.goal + amount, 0, 1)
    this.dir = amount >= 0 ? 1 : -1
    this.idleUntil = performance.now() + 4000
    this.skipIntro()
  }

  /**
   * Zoom the camera until `rect` (a region of the photo) fills the screen, or back
   * out with null. `fit` places the rect in a given screen box instead (in px), so
   * some of its surroundings stay visible. `instant` jumps straight there.
   */
  focus(
    rect: { x: number; y: number; w: number; h: number } | null,
    opts: {
      instant?: boolean
      done?: () => void
      fit?: (w: number, h: number) => { x: number; y: number; w: number; h: number }
      screen?: { rect: { x: number; y: number; w: number; h: number }; depth: number }
      /** The room stays in view around the target once landed (the laptop), so fetch the sharpest photo. */
      sharp?: boolean
    } = {},
  ) {
    if (rect) {
      this.focusRect = rect
      this.focusFit = opts.fit ?? null
      this.focusScreen = opts.screen ?? null
      // (behind the TV close-up or the wall of links it would be 0.5 to 1 MB nobody sees)
      this.focusSharp = !!opts.sharp
      if (opts.sharp) this.loadLargest()
    }
    const to = rect ? 1 : 0
    const instant = opts.instant || this.o.reducedMotion
    this.focusFrom = instant ? to : this.focusVal
    this.focusTo = to
    this.focusStart = performance.now()
    this.focusDur = (rect ? 1150 : 950) * Math.max(0.35, Math.abs(to - this.focusVal))
    this.focusDone = opts.done ?? null
    if (instant) this.focusVal = to
    this.skipIntro()
  }

  dispose() {
    this.disposed = true
    cancelAnimationFrame(this.raf)
    this.ro.disconnect()
    this.io?.disconnect()
    const c = this.o.canvas
    c.removeEventListener('pointerdown', this.onDown)
    window.removeEventListener('pointermove', this.onMove)
    window.removeEventListener('pointerup', this.onUp)
    window.removeEventListener('pointercancel', this.onUp)
    c.removeEventListener('wheel', this.onWheel)
    document.removeEventListener('visibilitychange', this.onVisibility)
    this.gl?.dispose()
  }

  /* ---------------- setup ---------------- */

  private makeRenderer() {
    const o = this.o
    return createRenderer(
      o.canvas,
      { depthSrc: o.depthSrc, cutout: o.cutout, reducedMotion: o.reducedMotion },
      {
        onUpload: () => this.uploads++,
        onFail: () => this.fail(),
        onRestore: () => this.restore(),
      },
    )
  }

  /**
   * The GPU dropped the WebGL context (iPhones do when a tab sits in the background) and gave it
   * back: start the renderer over on the same canvas, so the room is not left black.
   */
  private restore() {
    if (this.disposed || !this.gl) return
    this.gl.dispose()
    this.gl = this.makeRenderer()
    this.loadedWidth = 0
    this.drawnKey = ''
    if (!this.gl) {
      this.o.onFlat?.()
    } else if (this.size()) this.gl.resize(this.pxW, this.pxH)
    this.pickSource()
    if (this.focusRect && this.focusSharp) this.loadLargest()
  }

  private size() {
    return this.pxW > 0 && this.pxH > 0
  }

  /** The worker could not draw after all: pan the plain photo instead, as without WebGL. */
  private fail() {
    if (this.disposed || !this.gl) return
    this.gl.dispose()
    this.gl = null
    this.loadedWidth = 0
    this.o.onFlat?.()
    this.pickSource()
  }

  /** Loads the smallest photo that stays sharp at the current canvas size. */
  private pickSource() {
    const size = this.viewSize(this.steadyZoom())
    const needed = (this.w * this.dpr) / size.x
    const list = this.gl ? this.o.sources : this.o.flatSources
    const sorted = [...list].sort((a, b) => a.width - b.width)
    const pick = sorted.find((s) => s.width >= needed * 0.85) ?? sorted[sorted.length - 1]
    if (pick.width <= this.loadedWidth) return
    this.loadedWidth = pick.width
    const img = this.o.fallback
    const done = () => {
      if (!this.ready) {
        this.ready = true
        this.o.onReady?.()
      }
    }
    if (this.gl) this.gl.photo(pick.src).then(done, () => {})
    else {
      img.src = pick.src
      img.decode?.().then(done, done)
    }
  }

  /** Zooming in shows the photo much larger, so fetch the sharpest copy. */
  private loadLargest() {
    if (!this.gl) return
    const best = [...this.o.sources].sort((a, b) => b.width - a.width)[0]
    if (!best || best.width <= this.loadedWidth) return
    this.loadedWidth = best.width
    this.gl.photo(best.src).catch(() => {})
  }

  private resize() {
    const c = this.o.canvas
    const box = c.parentElement ?? c
    this.w = Math.max(1, box.clientWidth)
    this.h = Math.max(1, box.clientHeight)
    this.dpr = Math.min(window.devicePixelRatio || 1, 2)
    // phones have solid top and bottom bars across the whole width; on larger screens the bars
    // only hold a few buttons in the corners, so dots can sit between them
    if (this.o.interactive && window.matchMedia(COMPACT_QUERY).matches) {
      this.barTop = cssLength('--bar-h')
      this.barBottom = cssLength('--foot-h')
    } else {
      this.barTop = 0
      this.barBottom = 0
    }
    const pw = Math.round(this.w * this.dpr)
    const ph = Math.round(this.h * this.dpr)
    if (pw !== this.pxW || ph !== this.pxH) {
      this.pxW = pw
      this.pxH = ph
      // (a canvas handed to the worker is sized there)
      if (this.gl) this.gl.resize(pw, ph)
      else if (!handedOver(c)) {
        c.width = pw
        c.height = ph
      }
    }
    this.pickSource()
  }

  /* ---------------- input ---------------- */

  private onVisibility = () => {
    if (document.visibilityState === 'visible') this.restart()
  }

  /** Picks the loop back up after the tab was hidden or the room was scrolled out of view. */
  private restart() {
    if (this.disposed || document.visibilityState === 'hidden' || !this.onScreen) return
    this.last = 0
    cancelAnimationFrame(this.raf)
    this.raf = requestAnimationFrame(this.tick)
  }

  private onDown = (e: PointerEvent) => this.beginDrag(e.clientX, e.clientY)

  /** Start dragging through the room (also used by the hotspots and the window, which sit on the canvas). */
  beginDrag(clientX: number, clientY: number) {
    this.dragDist = 0
    if (this.focusVal > 0 || !this.o.interactive) return
    this.dragging = true
    this.dragX = clientX
    this.dragY = clientY
    this.skipIntro()
  }

  private onMove = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      this.mx = (e.clientX / window.innerWidth - 0.5) * 2
      this.my = (e.clientY / window.innerHeight - 0.5) * 2
    }
    if (!this.dragging) return
    const size = this.viewSize(this.zoom())
    const span = Math.max(0.0001, 1 - size.x)
    const dx = e.clientX - this.dragX
    const dy = e.clientY - this.dragY
    this.dragX = e.clientX
    this.dragY = e.clientY
    this.dragDist += Math.hypot(dx, dy)
    this.goal = clamp(this.goal - ((dx / this.w) * size.x) / span, 0, 1)
    if (dx) this.dir = dx < 0 ? 1 : -1
    // up and down too, where the photo is taller than the view (phones on their side)
    const spanY = 1 - size.y - 0.02
    if (spanY > 0.01) this.vGoal = clamp(this.vGoal - ((dy / this.h) * size.y) / spanY, 0, 1)
    this.idleUntil = performance.now() + 3500
  }

  private onUp = () => {
    this.dragging = false
  }

  private onWheel = (e: WheelEvent) => {
    if (this.focusVal > 0) return
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY
    this.nudge(d * 0.0006)
  }

  /* ---------------- camera ---------------- */

  /** Seconds the whole room stays in view before the camera eases in. */
  private static INTRO_HOLD = 2.4
  private static INTRO_EASE = 3.6

  private skipIntro() {
    // any deliberate move ends the opening hold, but the zoom still eases in
    if (this.readyAt >= 0 && this.time - this.readyAt < RoomView.INTRO_HOLD) this.readyAt = this.time - RoomView.INTRO_HOLD
  }

  /** How far in the settled camera sits: about 80% of the room's width on wide screens. */
  private steadyZoom() {
    const coverX = Math.min(1, this.w / this.h / this.o.aspect)
    return Math.max(1.07, coverX / Math.min(0.8, coverX / 1.07))
  }

  private introProgress() {
    if (!this.o.intro) return 1
    if (this.readyAt < 0) return 0
    return clamp((this.time - this.readyAt - RoomView.INTRO_HOLD) / RoomView.INTRO_EASE, 0, 1)
  }

  /** Current zoom: 1 shows the whole photo (cover fit). */
  private zoom() {
    const steady = this.steadyZoom()
    if (this.o.reducedMotion && this.o.intro) return 1.03
    return 1.03 + (steady - 1.03) * easeInOut(this.introProgress())
  }

  /** Fraction of the photo visible at once. */
  private viewSize(zoom: number) {
    const v = this.w / this.h
    const a = this.o.aspect
    return v < a ? { x: v / a / zoom, y: 1 / zoom } : { x: 1 / zoom, y: a / v / zoom }
  }

  private roomCamera(): Cam {
    const breathe = this.o.reducedMotion ? 0 : 0.5 - 0.5 * Math.cos(this.time * 0.2)
    const size = this.viewSize(this.zoom() * (1 + breathe * 0.02))
    const look = this.smx * 0.015
    const minX = size.x / 2 + 0.012
    const maxX = 1 - size.x / 2 - 0.012
    const cx = minX >= maxX ? 0.5 : clamp(minX + (maxX - minX) * ease(this.u) + look, minX, maxX)
    const sway = this.o.reducedMotion ? 0 : 0.006 * Math.sin(this.time * 0.3)
    const minY = size.y / 2 + 0.01
    const maxY = 1 - size.y / 2 - 0.01
    const baseY = maxY > minY ? minY + (maxY - minY) * this.v : 0.5
    const cy = clamp(baseY + sway + this.smy * 0.008, minY, maxY)
    // camera translation drives the parallax: follow the path, plus a little of the mouse
    const intro = this.introProgress()
    const t = (ease(this.u) - 0.5) * 2 * intro + this.smx * 0.3
    const k = 0.012
    return { cx, cy, size, shiftX: -t * k, shiftY: -this.smy * k * 0.3, dolly: breathe * 0.03 }
  }

  /** Blend from the room camera to one where `focusRect` fills the screen. */
  private camera(): Cam {
    const base = this.roomCamera()
    const f = this.focusVal
    const r = this.focusRect
    if (f <= 0 || !r) return base
    const v = this.w / this.h
    const a = this.o.aspect
    let sx: number
    let tx: number
    let ty: number
    const box = this.focusFit?.(this.w, this.h)
    if (box) {
      // scale and center so the rect lands exactly on `box`
      sx = (r.w * this.w) / box.w
      const sy = (sx * a) / v
      tx = r.x + r.w / 2 - ((box.x + box.w / 2) / this.w - 0.5) * sx
      ty = r.y + r.h / 2 - ((box.y + box.h / 2) / this.h - 0.5) * sy
    } else {
      // biggest screen-shaped box inside the rect, so the rect covers the whole view
      sx = r.w
      const sy = (sx * a) / v
      if (sy > r.h) sx = (r.h * v) / a
      sx *= 0.96
      tx = r.x + r.w / 2
      ty = r.y + r.h / 2
    }
    // zoom about the one point that stays put, so the move reads as flying straight in
    const ratio = sx / base.size.x
    const s = Math.exp(Math.log(base.size.x) + (Math.log(sx) - Math.log(base.size.x)) * f) / base.size.x
    const px = ratio === 1 ? tx : (tx - base.cx * ratio) / (1 - ratio)
    const py = ratio === 1 ? ty : (ty - base.cy * ratio) / (1 - ratio)
    return {
      cx: px + (base.cx - px) * s,
      cy: py + (base.cy - py) * s,
      size: { x: base.size.x * s, y: base.size.y * s },
      shiftX: base.shiftX * (1 - f),
      shiftY: base.shiftY * (1 - f),
      dolly: base.dolly * (1 - f),
    }
  }

  private project(x: number, y: number, depth: number, cam: Cam) {
    const d = this.gl ? depth - FOCUS_DEPTH : 0
    const qx = x + cam.shiftX * d + (x - cam.cx) * cam.dolly * d
    const qy = y + cam.shiftY * d + (y - cam.cy) * cam.dolly * d
    return { x: ((qx - cam.cx) / cam.size.x + 0.5) * this.w, y: ((qy - cam.cy) / cam.size.y + 0.5) * this.h }
  }

  private tick = (now: number) => {
    if (this.disposed || document.visibilityState === 'hidden' || !this.onScreen) return
    const dt = this.last ? Math.min(0.05, (now - this.last) / 1000) : 0
    this.last = now
    if (!this.covered || this.focusVal !== this.focusTo) this.time += dt
    if (this.ready && this.readyAt < 0) this.readyAt = this.time

    // focus tween
    if (this.focusVal !== this.focusTo || this.focusDone) {
      const p = clamp((now - this.focusStart) / this.focusDur, 0, 1)
      this.focusVal = this.focusFrom + (this.focusTo - this.focusFrom) * flyEase(p)
      if (p >= 1) {
        this.focusVal = this.focusTo
        const cb = this.focusDone
        this.focusDone = null
        cb?.()
      }
    }

    const settled = this.introProgress() > 0
    const moving = !this.o.reducedMotion && !this.paused && !this.covered && !this.dragging && now > this.idleUntil && settled && this.focusVal === 0
    if (moving) {
      // one slow pass across the room takes about a minute, then it turns around
      this.goal += this.dir * dt * 0.017
      if (this.goal > 1) {
        this.goal = 1
        this.dir = -1
      } else if (this.goal < 0) {
        this.goal = 0
        this.dir = 1
      }
    }
    this.u += (this.goal - this.u) * Math.min(1, dt * 2.2)
    this.v += (this.vGoal - this.v) * Math.min(1, dt * 2.2)
    // the mouse only steers gently, and catches up slowly
    const k = Math.min(1, dt * 0.9)
    this.smx += (this.mx - this.smx) * k
    this.smy += (this.my - this.smy) * k

    // the world outside keeps going, except while the camera is all the way in (the frame is static then)
    if (this.focusVal < 1 && !this.covered) this.lifeTime += dt

    const cam = this.camera()
    const gl = this.gl
    if (gl && this.ready) {
      const frame: RoomFrame = {
        cx: cam.cx,
        cy: cam.cy,
        sx: cam.size.x,
        sy: cam.size.y,
        shiftX: cam.shiftX,
        shiftY: cam.shiftY,
        dolly: cam.dolly,
        lifeTime: this.lifeTime,
      }
      // A still camera (zoomed all the way in, or reduced motion) makes the same frame again
      // and again. In a worker it is only redrawn a few times a second; on the page, as before
      // the worker, only while zoomed all the way in. Not never: WebKit can drop a WebGL frame
      // drawn while the canvas was hidden (it fades in, or comes back from the Brain), and a
      // redraw brings it back. 1e-6 of the photo is far below a pixel.
      const camKey = [frame.cx, frame.cy, frame.sx, frame.sy, frame.shiftX, frame.shiftY, frame.dolly].map((v) => v.toFixed(6)).join()
      const key = `${camKey}|${this.o.reducedMotion ? 0 : frame.lifeTime}|${this.pxW}x${this.pxH}|${this.uploads}`
      const still = key === this.drawnKey && now - this.drawnAt < 250 && (gl.keepsFrame || this.focusVal === 1)
      if (!still) {
        this.drawnKey = key
        this.drawnAt = now
        gl.draw(frame)
      }
    } else if (!gl) {
      // flat fallback: position the photo so the same region shows
      const img = this.o.fallback
      const iw = this.w / cam.size.x
      const ih = this.h / cam.size.y
      img.style.width = `${iw}px`
      img.style.height = `${ih}px`
      img.style.transform = `translate(${(-cam.cx * iw + this.w / 2).toFixed(1)}px, ${(-cam.cy * ih + this.h / 2).toFixed(1)}px)`
    }

    const cb = this.o.onFrame
    if (cb) {
      // dots fade out near the edges (and under the top and bottom bars, which would catch the tap);
      // narrow phones get a thinner edge so more of them stay tappable
      const margin = Math.min(24, this.w * 0.04)
      const fade = Math.min(40, this.w * 0.06)
      const top = Math.max(margin, this.barTop + 4)
      const bottom = Math.max(margin, this.barBottom + 4)
      const spots: ProjectedSpot[] = this.o.spots.map((s) => {
        const p = this.project(s.x, s.y, s.depth, cam)
        const inView = clamp(Math.min(p.x - margin, this.w - margin - p.x, p.y - top, this.h - bottom - p.y) / fade, 0, 1)
        return { id: s.id, x: p.x, y: p.y, inView: inView * (1 - this.focusVal) }
      })
      const zones: ProjectedZone[] = (this.o.zones ?? []).map((z) => {
        const a = this.project(z.x, z.y, z.depth, cam)
        const b = this.project(z.x + z.w, z.y + z.h, z.depth, cam)
        return { id: z.id, x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }
      })
      let screen: FocusFrame['screen'] = null
      const fs = this.focusScreen
      if (fs && this.focusVal > 0) {
        const a = this.project(fs.rect.x, fs.rect.y, fs.depth, cam)
        const b = this.project(fs.rect.x + fs.rect.w, fs.rect.y + fs.rect.h, fs.depth, cam)
        screen = { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }
      }
      cb(spots, zones, { value: this.focusVal, screen })
    }
    this.raf = requestAnimationFrame(this.tick)
  }
}
