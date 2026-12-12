// A "notch": a small dark window that stays on top of everything, even
// other programs (Document Picture-in-Picture: Chrome and Edge on a
// computer). You place it at the top of the screen. One thin line, always
// all of it: clock · phase · subject · task, and pause / resume. Opened from the Focus screen; FloatingTimerHost is
// always mounted (App), so the window keeps working on any screen.
import { useSyncExternalStore } from 'react'
import type { Subject } from '../data/types'
import { useLive, useLiveMaybe } from '../data/useLive'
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
  const win = await api.requestWindow({ width: 360, height: 34 })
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
  const taskId = state?.taskId ?? null
  const task = useLiveMaybe(() => (taskId ? repo.getTask(taskId) : Promise.resolve(undefined)), [taskId])
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  if (state === null || state.phase === 'ready') {
    return (
      <div className="notch">
        <span className="notch-clock idle">⏱</span>
        <span className="notch-details">{f.floatIdle}</span>
      </div>
    )
  }
  const paused = isPaused(state)
  const subjectId = task ? (task.subject_id ?? null) : (state.subjectId ?? null)
  const subject = subjects.find((x) => x.id === subjectId)?.name
  const what = task?.title ?? state.label ?? f.freeFocus
  return (
    <div className={`notch ${state.phase}${paused ? ' paused' : ''}`}>
      <span className="notch-clock">
        {paused ? '⏸' : '⏱'} {formatClock(remainingMs(state, now))}
      </span>
      <span className="notch-details">
        {/* The clock colour already says focus (red) or break (green): the break is also named. */}
        {(state.phase !== 'focus' || subject) && (
          <span className="notch-phase" title={subject ?? undefined}>{state.phase !== 'focus' ? f.phase[state.phase] : subject}</span>
        )}
        <span className="notch-task" title={what}>{what}</span>
      </span>
      {state.phase === 'focus' && isRunning(state) && (
        <button className="notch-btn" aria-label={f.pause} title={f.pause} onClick={() => repo.setFocusState(pause(state, Date.now()))}>
          ⏸
        </button>
      )}
      {paused && (
        <button className="notch-btn" aria-label={f.resume} title={f.resume} onClick={() => repo.setFocusState(resume(state, Date.now()))}>
          ▶
        </button>
      )}
    </div>
  )
}
