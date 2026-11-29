// Always mounted (once): moves the pomodoro timer on every second,
// on whatever screen you are, plays the ding, keeps the browser tab title up
// to date ("12:34 · Focus"). The visible ⏱ badge is FocusBadge below.
import { useEffect, useState } from 'react'
import { NavLink } from 'react-router-dom'
import * as repo from '../data/repo'
import { useLive } from '../data/useLive'
import { useI18n } from '../i18n'
import { formatClock, remainingMs, type FocusState } from '../logic/focus'
import { DEFAULT_FOCUS_SOUND, playSound, unlockSound } from './sound'

/** Ticking clock for screens that show the timer. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), intervalMs)
    return () => clearInterval(timer)
  }, [intervalMs])
  return now
}

export function useFocusState(): FocusState | null {
  return useLive(repo.getFocusState, [], null as FocusState | null)
}

export default function FocusRunner() {
  const { t } = useI18n()
  const now = useNow()
  const state = useFocusState()

  // Browsers allow sound only after a click: the first tap anywhere in the app
  // enables it, so the end sound plays even after the page was reloaded.
  useEffect(() => {
    const enable = () => unlockSound()
    window.addEventListener('pointerdown', enable)
    window.addEventListener('keydown', enable)
    return () => {
      window.removeEventListener('pointerdown', enable)
      window.removeEventListener('keydown', enable)
    }
  }, [])

  useEffect(() => {
    repo
      .focusTick(now)
      .then(async (ended) => ended && playSound((await repo.getSetting('focusSound')) ?? DEFAULT_FOCUS_SOUND))
      .catch((e) => console.error('Focus timer:', e))
  }, [now])

  const active = state !== null && state.phase !== 'ready'
  const clock = active ? formatClock(remainingMs(state, now)) : ''
  const phase = state ? t.focus.phase[state.phase] : ''

  useEffect(() => {
    document.title = active ? `${clock} · ${phase}` : t.appName
  }, [active, clock, phase, t.appName])

  return null
}

/** The small ⏱ badge (shown in the sidebar and the phone's top bar). */
export function FocusBadge() {
  const { t } = useI18n()
  const now = useNow()
  const state = useFocusState()
  if (state === null || state.phase === 'ready') return null
  return (
    <NavLink to="/focus" className={`focus-badge ${state.phase}${state.endsAt === null ? ' paused' : ''}`}>
      {t.focus.badge(formatClock(remainingMs(state, now)), t.focus.phase[state.phase])}
    </NavLink>
  )
}
