/**
 * A CSS length custom property (--bar-h, --foot-h), in px, as laid out inside the app. Reading
 * the property's text would miss values set on `.app.is-compact` and values that use calc() or
 * env() (the phone bars add the notch and home-indicator insets), so this measures it.
 */
export function cssLength(name: string, fallback = 0): number {
  if (typeof document === 'undefined') return fallback
  const host = document.querySelector('.app') ?? document.body
  const probe = document.createElement('div')
  probe.style.cssText = `position:absolute;top:0;left:0;width:0;height:var(${name});visibility:hidden;pointer-events:none`
  host.appendChild(probe)
  const h = probe.getBoundingClientRect().height
  probe.remove()
  return h > 0 ? h : fallback
}

let bars_: { key: string; top: number; bottom: number } | null = null

/**
 * The top and bottom bars' heights, re-measured whenever the window size or the app's layout
 * class changes (cheap to call every frame). The zoom targets and the TV close-up keep clear of them.
 */
export function barHeights() {
  const key = `${window.innerWidth}x${window.innerHeight}:${document.querySelector('.app')?.classList.contains('is-compact')}`
  if (bars_?.key !== key) bars_ = { key, top: cssLength('--bar-h', 68), bottom: cssLength('--foot-h', 64) }
  return bars_
}
