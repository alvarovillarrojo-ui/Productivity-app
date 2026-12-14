import { describe, expect, it } from 'vitest'
import {
  DEFAULT_FOCUS_SETTINGS as S,
  finishPhase,
  focusMinutesDone,
  formatClock,
  pause,
  remainingMs,
  resume,
  startFocus,
  switchTask,
  manualStarts,
} from './focus'

const MIN = 60_000
const T0 = Date.UTC(2026, 10, 23, 9, 0) // 23 Nov 2026 09:00

describe('pomodoro timer', () => {
  it('a focus round lasts 25 minutes', () => {
    const s = startFocus(null, 'task1', S, T0)
    expect(s).toMatchObject({ taskId: 'task1', phase: 'focus', round: 0 })
    expect(remainingMs(s, T0 + 5 * MIN)).toBe(20 * MIN)
    expect(focusMinutesDone(s, S, T0 + 12.5 * MIN)).toBe(12)
  })

  it('switching task mid-round: the old task keeps the minutes done, the last one gets the rest', () => {
    const s = startFocus(null, 'a', S, T0)
    const first = switchTask(s, 'b', {}, S, T0 + 10.4 * MIN)
    expect([first.minutes, first.startedAt]).toEqual([10, s.startedAt])
    expect(first.state).toMatchObject({ taskId: 'b', recordedMs: 10 * MIN, startedAt: new Date(T0 + 10.4 * MIN).toISOString() })
    expect(remainingMs(first.state, T0 + 10.4 * MIN)).toBe(remainingMs(s, T0 + 10.4 * MIN)) // the clock goes on
    expect(focusMinutesDone(first.state, S, T0 + 15 * MIN)).toBe(5) // only b's minutes
    const second = switchTask(first.state, null, { label: 'Reading', subjectId: 'sub' }, S, T0 + 18 * MIN)
    expect(second.minutes).toBe(8)
    expect(second.state).toMatchObject({ taskId: null, label: 'Reading', subjectId: 'sub' })
    const { record, state } = finishPhase(second.state, S, T0 + 25 * MIN)
    expect(record).toBe(7) // 10 + 8 + 7 = 25
    expect(state).toMatchObject({ recordedMs: 0, finished: { taskId: null, minutes: 7 } })
    // In a break only the task changes.
    expect(switchTask(state, 'c', {}, S, T0 + 26 * MIN)).toMatchObject({ minutes: 0, state: { taskId: 'c', phase: 'short' } })
  })

  it('pausing freezes the time left; resuming continues from there', () => {
    const paused = pause(startFocus(null, 't', S, T0), T0 + 10 * MIN)
    expect(remainingMs(paused, T0 + 60 * MIN)).toBe(15 * MIN)
    const resumed = resume(paused, T0 + 60 * MIN)
    expect(remainingMs(resumed, T0 + 65 * MIN)).toBe(10 * MIN)
  })

  it('after focus: records 25 min and starts a short break', () => {
    const { state, record } = finishPhase(startFocus(null, 't', S, T0), S, T0 + 25 * MIN)
    expect(record).toBe(25)
    expect(state).toMatchObject({ phase: 'short', round: 1, finished: { taskId: 't', minutes: 25 } })
    expect(remainingMs(state, T0 + 25 * MIN)).toBe(5 * MIN)
  })

  it('every 4th break is a long one', () => {
    let s = startFocus(null, 't', S, T0)
    const phases: string[] = []
    for (let i = 0; i < 4; i++) {
      s = finishPhase(s, S, T0).state // focus → break
      phases.push(s.phase)
      s = finishPhase(s, S, T0).state // break → focus (starts by itself)
    }
    expect(phases).toEqual(['short', 'short', 'short', 'long'])
  })

  it('after a break: the next focus round starts by itself (nothing recorded yet)', () => {
    const afterFocus = finishPhase(startFocus(null, 't', S, T0), S, T0).state
    const { state, record } = finishPhase(afterFocus, S, T0 + 5 * MIN)
    expect(record).toBeNull()
    expect(state).toMatchObject({ phase: 'focus', round: 1, taskId: 't', startedAt: new Date(T0 + 5 * MIN).toISOString() })
    expect(remainingMs(state, T0 + 5 * MIN)).toBe(25 * MIN)
  })

  it('after a break, with auto start off: waits for you', () => {
    const off = { ...S, autoStart: false }
    const afterFocus = finishPhase(startFocus(null, 't', off, T0), off, T0).state
    const { state, record } = finishPhase(afterFocus, off, T0 + 5 * MIN)
    expect(record).toBeNull()
    expect(state).toMatchObject({ phase: 'ready', endsAt: null, round: 1 })
  })

  it('switching task starts a new count', () => {
    const afterFocus = finishPhase(startFocus(null, 'a', S, T0), S, T0).state
    expect(startFocus(afterFocus, 'a', S, T0).round).toBe(1)
    expect(startFocus(afterFocus, 'b', S, T0).round).toBe(0)
  })

  it('formats the clock', () => {
    expect(formatClock(25 * MIN)).toBe('25:00')
    expect(formatClock(61_500)).toBe('01:02')
    expect(formatClock(0)).toBe('00:00')
  })
})

describe('pomodoros added by hand', () => {
  it('one after another, with the short break in between', () => {
    const starts = manualStarts('2026-12-14', '09:00', 3, 25, 5).map((s) => new Date(s))
    expect(starts.map((d) => `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`)).toEqual(['9:00', '9:30', '10:00'])
    expect(starts[0].getDate()).toBe(14)
  })
  it('at least 1 and at most 20', () => {
    expect(manualStarts('2026-12-14', '09:00', 0, 25, 5)).toHaveLength(1)
    expect(manualStarts('2026-12-14', '09:00', 99, 25, 5)).toHaveLength(20)
  })
})
