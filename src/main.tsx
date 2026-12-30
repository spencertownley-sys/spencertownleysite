import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/nunito'
import '@fontsource-variable/jetbrains-mono'
import '@fontsource-variable/orbitron'
import '@fontsource-variable/space-grotesk'
import './styles/base.css'
import './styles/room.css'
import './styles/brain.css'
import './styles/panels.css'
import './styles/laptop.css'
import './styles/games.css'
import './styles/links.css'
import App from './App'
import { ErrorBoundary } from './components/ErrorBoundary'
import { installAudioUnlock } from './lib/audio'
import { installReloadOnStaleChunks } from './lib/reload'

installReloadOnStaleChunks()
installAudioUnlock()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
