// What the full-screen overlays share (content panels, the laptop desktop, the game console,
// the wall of links): keeping Tab inside them, taking focus and handing it back, the window
// size, and the easing their fades use.
import { useEffect, useLayoutEffect, useState, type KeyboardEvent, type RefObject } from 'react'

/** Everything Tab can land on inside an overlay. */
export const FOCUSABLE = 'a[href], button:not([disabled]), iframe, input, select, textarea, [tabindex]:not([tabindex="-1"])'

/** onKeyDown for an overlay's root: Tab and Shift+Tab wrap around inside it (WCAG 2.4.3). */
export function trapTab(e: KeyboardEvent<HTMLElement>, root: HTMLElement | null) {
  if (e.key !== 'Tab' || !root) return
  const els = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.offsetParent !== null)
  if (!els.length) return
  const first = els[0]
  const last = els[els.length - 1]
  if (e.shiftKey && (document.activeElement === first || document.activeElement === root)) {
    e.preventDefault()
    last.focus()
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault()
    first.focus()
  }
}

/**
 * Moves focus into `root` as the overlay opens and back to whatever had it (the hotspot or
 * label that opened it) when it closes. A layout effect, so it runs before children focus.
 */
export function useTakeFocus(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const back = document.activeElement as HTMLElement | null
    root.current?.focus({ preventScroll: true })
    return () => {
      if (back && document.contains(back)) back.focus({ preventScroll: true })
    }
  }, [root])
}

/** The window's size, kept current. */
export function useViewport() {
  const [view, setView] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const onResize = () => setView({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return view
}

/** Smoothstep: 0 below a, 1 above b, an S-curve between. */
export function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
