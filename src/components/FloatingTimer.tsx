// A mini timer in its own small window that stays on top of everything,
// even other programs (Document Picture-in-Picture: Chrome and Edge on a
// computer). It shows the same "⏱ 12:34 · Focus" as the sidebar badge, with
// pause / resume. Opened from the Focus screen; FloatingTimerHost is always
// mounted (App), so the window keeps working on any screen.
import { useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import * as repo from '../data/repo'
import { useI18n } from '../i18n'
import { formatClock, isPaused, isRunning, pause, remainingMs, resume } from '../logic/focus'
import { useFocusState, useNow } from './FocusRunner'

interface PipApi {
  requestWindow(options: { width: number; height: number }): Promise<Window>
  window: Window | null
}
const pipApi = (): PipApi | null => (window as unknown as { documentPictureInPicture?: PipApi }).documentPictureInPicture ?? null

/** Can this browser open the floating window? */
export const canFloat = (): boolean => pipApi() !== null

// The open window (one at most), shared with the host.
let floating: Window | null = null
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

/** Opens the floating mini timer (or brings the open one forward). */
export async function openFloatingTimer(): Promise<void> {
  const api = pipApi()
  if (!api) return
  if (floating) return floating.focus()
  const win = await api.requestWindow({ width: 260, height: 96 })
  // The app's styles, so the badge looks the same.
  for (const sheet of [...document.styleSheets]) {
    try {
      const style = win.document.createElement('style')
      style.textContent = [...sheet.cssRules].map((r) => r.cssText).join('\n')
      win.document.head.appendChild(style)
    } catch {
      if (sheet.href) {
        const link = win.document.createElement('link')
        link.rel = 'stylesheet'
        link.href = sheet.href
        win.document.head.appendChild(link)
      }
    }
  }
  win.document.title = '⏱'
  win.document.body.className = 'floating-timer-body'
  win.addEventListener('pagehide', () => {
    floating = null
    emit()
  })
  floating = win
  emit()
}

/** Always mounted: draws the mini timer inside the floating window when it is open. */
export function FloatingTimerHost() {
  const win = useSyncExternalStore(subscribe, () => floating)
  return win ? createPortal(<MiniTimer />, win.document.body) : null
}

function MiniTimer() {
  const { t } = useI18n()
  const f = t.focus
  const now = useNow()
  const state = useFocusState()
  if (state === null || state.phase === 'ready') return <div className="floating-timer muted">⏱ {f.floatIdle}</div>
  const paused = isPaused(state)
  return (
    <div className="floating-timer">
      <span className={`focus-badge ${state.phase}${state.endsAt === null ? ' paused' : ''}`}>{f.badge(formatClock(remainingMs(state, now)), f.phase[state.phase])}</span>
      {state.phase === 'focus' && isRunning(state) && (
        <button className="btn" aria-label={f.pause} title={f.pause} onClick={() => repo.setFocusState(pause(state, Date.now()))}>
          ⏸
        </button>
      )}
      {paused && (
        <button className="btn primary" aria-label={f.resume} title={f.resume} onClick={() => repo.setFocusState(resume(state, Date.now()))}>
          ▶
        </button>
      )}
    </div>
  )
}
