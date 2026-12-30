import { Component, type ReactNode } from 'react'
import { isChunkError, reloadOnce } from '../lib/reload'

interface State {
  failed: boolean
}

/** Keeps a crash (or a chunk gone missing after a deploy) from leaving a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    // a stale tab after a deploy: reload once to pick up the new build
    if (isChunkError(error)) reloadOnce()
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="crash">
        <h1>Spencer Townley</h1>
        <p>Something on this page did not load. A reload usually fixes it.</p>
        <button type="button" className="btn btn-solid" onClick={() => window.location.reload()}>
          Reload the page
        </button>
      </main>
    )
  }
}
