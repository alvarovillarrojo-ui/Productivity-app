// Entry point: mounts the React app into <div id="root"> in index.html.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { I18nProvider } from './i18n'
import '@fontsource-variable/inter'
import './styles.css'
import { registerSW } from 'virtual:pwa-register'

// Updates: when a new version is published, the installed app downloads it
// and reloads itself (autoUpdate). It looks for one when the app opens, when
// it comes back on screen and every hour, so an app left open doesn't stay
// on an old version. Your data is in the browser, so a reload keeps it.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return
    const check = () => {
      if (navigator.onLine) registration.update().catch(() => {})
    }
    setInterval(check, 60 * 60 * 1000)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check()
    })
  },
})

// HashRouter keeps the page path after a "#" (e.g. /#/tasks). That way the app
// works on any static host, including a GitHub Pages sub-path, without a
// server that knows about our pages.
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <I18nProvider>
      <HashRouter>
        <App />
      </HashRouter>
    </I18nProvider>
  </StrictMode>,
)
