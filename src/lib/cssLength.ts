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
