import { useEffect, useState, useSyncExternalStore } from 'react'

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mql = window.matchMedia(query)
      mql.addEventListener('change', cb)
      return () => mql.removeEventListener('change', cb)
    },
    () => window.matchMedia(query).matches,
    // prerendering (scripts/prerender.mjs) has no window: no query matches there
    () => false,
  )
}

/** Touch screens without a mouse: no hover, and usually no Esc key. */
export const TOUCH_QUERY = '(hover: none)'

export const COMPACT_QUERY = '(max-width: 639px), (max-height: 479px)'
export const PORTRAIT_QUERY = '(max-aspect-ratio: 5/6)'

export function useReducedMotion(): boolean {
  return useMediaQuery('(prefers-reduced-motion: reduce)')
}

/** Current local time, refreshed every `ms` milliseconds. */
export function useNow(ms: number): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), ms)
    return () => window.clearInterval(id)
  }, [ms])
  return now
}
