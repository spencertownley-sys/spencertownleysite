// After a deploy the old hashed files are gone, so a tab that was already open can fail to
// load the next lazy chunk (the Brain, the map). Reloading once picks up the new build.

const KEY = 'st-reloaded-at'

/** True for the errors browsers raise when a module or chunk can no longer be fetched. */
export function isChunkError(err: unknown) {
  const msg = err instanceof Error ? `${err.name} ${err.message}` : String(err)
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported|ChunkLoadError|Unable to preload CSS/i.test(msg)
}

/** Reloads the page, unless it already reloaded for this reason in the last 20 seconds (no loops). Returns whether it did. */
export function reloadOnce() {
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0)
    if (Date.now() - last < 20_000) return false
    sessionStorage.setItem(KEY, String(Date.now()))
  } catch {
    // storage blocked: still reload, the 20 s guard just cannot apply
  }
  window.location.reload()
  return true
}

export function installReloadOnStaleChunks() {
  window.addEventListener('vite:preloadError', (e) => {
    if (reloadOnce()) e.preventDefault()
  })
}
