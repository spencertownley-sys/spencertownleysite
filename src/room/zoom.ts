// Places in the Room the camera can fly into: the laptop (its desktop), the TV
// cabinet (the game console), and the pothos on the shelf (all my links). The camera (roomView) and the overlay drawn on top
// both use these boxes, so the overlay lands exactly on the screen in the photo.
import { useEffect, useState } from 'react'
import { ROOM_PHOTO, roomObjects } from './objects'
import { useViewport } from '../lib/overlay'
import { barHeights } from '../lib/cssLength'

export type ZoomTarget = 'laptop' | 'console' | 'plant'

/** A box on screen, in CSS pixels. */
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** A rectangle of the photo, 0..1. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** Fired on window (detail: the ZoomTarget) when the camera has finished flying in. */
export const ZOOM_ARRIVED = 'room-zoom-arrived'

const PHOTO_W = 3840
const PHOTO_H = PHOTO_W / ROOM_PHOTO.aspect

/** Room to leave on screen around a target, in px; top and bottom are measured from the bars. */
interface Margins {
  top: number
  bottom: number
  side: (w: number) => number
}

const targets: Record<ZoomTarget, { frame: Rect; screen: Rect; depth: number; margins: Margins }> = {
  // the laptop screen fills the space between the top and bottom bars, bezel still in view
  laptop: {
    frame: ROOM_PHOTO.laptopScreen,
    screen: ROOM_PHOTO.laptopScreen,
    depth: roomObjects.laptop.spot.depth,
    margins: { top: 18, bottom: 20, side: (w) => Math.max(40, w * 0.06) },
  },
  // the TV and cabinet, filling the space between the top and bottom bars
  console: { frame: ROOM_PHOTO.tvUnit, screen: ROOM_PHOTO.tvScreen, depth: roomObjects.tv.spot.depth, margins: { top: 8, bottom: 4, side: () => 24 } },
  // the pothos and its shelf; the wall of links fades in over it as the camera lands
  plant: { frame: ROOM_PHOTO.plant, screen: ROOM_PHOTO.plant, depth: roomObjects.plant.spot.depth, margins: { top: 8, bottom: 4, side: () => 24 } },
}

/**
 * Where a target's frame lands: as big as fits inside the margins, then nudged so the
 * photo's own edges never come into view (the TV cabinet sits right at the left edge).
 */
export function zoomBox(target: ZoomTarget, w: number, h: number): Box {
  const { frame: r, margins: m } = targets[target]
  // the margins sit below the top bar and above the bottom one, whatever height they have now
  // (phones add the notch and the home indicator)
  const bars = barHeights()
  const marginTop = bars.top + m.top
  const marginBottom = bars.bottom + m.bottom
  const aspect = (r.w * PHOTO_W) / (r.h * PHOTO_H)
  const side = m.side(w)
  const aw = Math.max(1, w - side * 2)
  const ah = Math.max(1, h - marginTop - marginBottom)
  let bw = aw
  let bh = bw / aspect
  if (bh > ah) {
    bh = ah
    bw = bh * aspect
  }
  let x = (w - bw) / 2
  let y = marginTop + (ah - bh) / 2
  const sx = bw / r.w
  const sy = bh / r.h
  const left = x - r.x * sx
  if (left > 0) x -= left
  const right = x + (1 - r.x) * sx
  if (right < w) x += w - right
  const top = y - r.y * sy
  if (top > 0) y -= top
  const bottom = y + (1 - r.y) * sy
  if (bottom < h) y += h - bottom
  return { x, y, w: bw, h: bh }
}

/** Where a target's screen (the part the overlay covers) lands. */
export function screenBox(target: ZoomTarget, w: number, h: number): Box {
  const { frame: r, screen: s } = targets[target]
  const b = zoomBox(target, w, h)
  return {
    x: b.x + ((s.x - r.x) / r.w) * b.w,
    y: b.y + ((s.y - r.y) / r.h) * b.h,
    w: (s.w / r.w) * b.w,
    h: (s.h / r.h) * b.h,
  }
}

export const zoomFrame = (target: ZoomTarget) => targets[target].frame

/** The target's screen in the photo, and its depth, so the camera can report where it is mid-flight. */
export const zoomScreen = (target: ZoomTarget) => ({ rect: targets[target].screen, depth: targets[target].depth })

/**
 * Live camera state, written by the Room every frame: how far in the zoom is (0..1, eased)
 * and where the target's screen is on screen right now (null when not zooming). Overlays
 * read it in their own animation frames to stay glued to the photo while the camera moves.
 */
export const zoomTrack: { progress: number; box: Box | null } = { progress: 0, box: null }

/** The screen box for a target, kept in step with the window size (null: not framed). */
export function useScreenBox(target: ZoomTarget | null) {
  const size = useViewport()
  return target ? screenBox(target, size.w, size.h) : null
}

/** True once the camera has landed on `target` (immediately when there is no camera). */
export function useArrived(target: ZoomTarget, immediate: boolean) {
  const [arrived, setArrived] = useState(immediate)
  useEffect(() => {
    if (arrived) return
    const land = (e: Event) => {
      if ((e as CustomEvent<ZoomTarget>).detail === target) setArrived(true)
    }
    window.addEventListener(ZOOM_ARRIVED, land)
    const fallback = window.setTimeout(() => setArrived(true), 2400)
    return () => {
      window.removeEventListener(ZOOM_ARRIVED, land)
      window.clearTimeout(fallback)
    }
  }, [arrived, target])
  return arrived
}
