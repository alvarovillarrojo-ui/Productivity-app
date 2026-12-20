// Pomodoro timer: pure state changes, no clock and no storage, so they can be
// tested. The current state is saved in the device settings, which is why the
// timer keeps running when you switch screens or reload the page.
//
// Cycle: focus (25 min) → short break (5) → focus → … every 4th break is a
// long break (15). A finished focus adds its minutes to the task's actual
// hours; stopping early saves the minutes done so far.
//
// SWITCHING TASK without stopping (switchTask): the minutes done so far in
// the round go to the old task (a session, not "completed"), and the clock
// goes on with the new one. `recordedMs` remembers what this round already
// saved, so at the end the last task gets only the rest (25 = 10 + 15).

export interface FocusSettings {
  focus: number
  shortBreak: number
  longBreak: number
  /** A long break after this many focus rounds. */
  longEvery: number
  /** Start the next focus round by itself when a break ends (missing = yes). */
  autoStart?: boolean
}

export const DEFAULT_FOCUS_SETTINGS: FocusSettings = { focus: 25, shortBreak: 5, longBreak: 15, longEvery: 4 }

export type FocusPhase = 'focus' | 'short' | 'long' | 'ready'

export interface FocusState {
  /** The task being worked on, or null for a free focus session. */
  taskId: string | null
  /** 'ready' = waiting for you to start the next focus round. */
  phase: FocusPhase
  /** When the running phase ends (ms since 1970); null when paused/ready. */
  endsAt: number | null
  /** Time left when paused (ms); null when running/ready. */
  remainingMs: number | null
  /** When the current focus round started (ISO), for the session log. */
  startedAt: string | null
  /** Focus rounds completed in this run (for the long break). */
  round: number
  /** For a free focus (no task): what it was for, e.g. a calendar event's title. */
  label?: string | null
  /** For a free focus (no task): the subject studied, if chosen. */
  subjectId?: string | null
  /** …and the topic or exam/project within it. */
  topicId?: string | null
  examId?: string | null
  /** Focus time of this round already saved for earlier tasks (task switches); missing = 0. */
  recordedMs?: number
  /** Set right after a focus round ends: asks "mark the task done?". */
  finished: { taskId: string | null; minutes: number } | null
}

const MIN = 60_000

export const isRunning = (s: FocusState | null): boolean => s !== null && s.endsAt !== null
export const isPaused = (s: FocusState | null): boolean => s !== null && s.remainingMs !== null

/** Length of a phase in minutes. */
export function phaseMinutes(phase: FocusPhase, settings: FocusSettings): number {
  if (phase === 'focus') return settings.focus
  if (phase === 'short') return settings.shortBreak
  if (phase === 'long') return settings.longBreak
  return 0
}

/** Starts a focus round (keeps the round count when continuing). */
export function startFocus(prev: FocusState | null, taskId: string | null, settings: FocusSettings, now: number): FocusState {
  const sameRun = prev !== null && prev.taskId === taskId
  return {
    taskId,
    phase: 'focus',
    endsAt: now + settings.focus * MIN,
    remainingMs: null,
    startedAt: new Date(now).toISOString(),
    round: sameRun ? prev.round : 0,
    finished: null,
  }
}

/** Milliseconds left in the current phase (0 when ready). */
export function remainingMs(s: FocusState, now: number): number {
  if (s.endsAt !== null) return Math.max(0, s.endsAt - now)
  return s.remainingMs ?? 0
}

export function pause(s: FocusState, now: number): FocusState {
  if (s.endsAt === null) return s
  return { ...s, endsAt: null, remainingMs: Math.max(0, s.endsAt - now) }
}

export function resume(s: FocusState, now: number): FocusState {
  if (s.remainingMs === null) return s
  return { ...s, endsAt: now + s.remainingMs, remainingMs: null }
}

/** Whole minutes of focus done so far in the current focus round (on the current task). */
export function focusMinutesDone(s: FocusState, settings: FocusSettings, now: number): number {
  if (s.phase !== 'focus') return 0
  return Math.max(0, Math.floor((settings.focus * MIN - remainingMs(s, now) - (s.recordedMs ?? 0)) / MIN))
}

/** What a free focus is for (no task). */
export type FocusTarget = Pick<FocusState, 'label' | 'subjectId' | 'topicId' | 'examId'>

/**
 * Switches to another task (or a free focus) without stopping the clock.
 * In a focus round, the minutes done so far go to the old task (`minutes`,
 * from `startedAt`; 0 = nothing to save) and the new task starts counting
 * now. In a break or between rounds, only the task changes.
 */
export function switchTask(
  s: FocusState,
  taskId: string | null,
  target: FocusTarget,
  settings: FocusSettings,
  now: number,
): { state: FocusState; minutes: number; startedAt: string | null } {
  const free = taskId === null
  const next = {
    ...s,
    taskId,
    label: free ? (target.label ?? null) : null,
    // Also for a task: a block of several subjects says which one you are on.
    subjectId: target.subjectId ?? null,
    topicId: target.topicId ?? null,
    examId: target.examId ?? null,
    finished: null,
  }
  if (s.phase !== 'focus') return { state: next, minutes: 0, startedAt: null }
  const elapsed = settings.focus * MIN - remainingMs(s, now)
  const minutes = Math.max(0, Math.round((elapsed - (s.recordedMs ?? 0)) / MIN))
  return {
    state: { ...next, startedAt: new Date(now).toISOString(), recordedMs: (s.recordedMs ?? 0) + minutes * MIN },
    minutes,
    startedAt: s.startedAt,
  }
}

/**
 * What happens when the running phase has ended (call when now ≥ endsAt):
 *  - after FOCUS: record `minutes`, start the break (long every N rounds);
 *  - after a BREAK: wait ('ready') for you to start the next focus round.
 * Returns the new state and, after a focus round, the minutes to record.
 */
export function finishPhase(s: FocusState, settings: FocusSettings, now: number): { state: FocusState; record: number | null } {
  if (s.phase === 'focus') {
    const round = s.round + 1
    const phase = round % settings.longEvery === 0 ? 'long' : 'short'
    // After task switches, the last task gets only what is left of the round.
    const record = Math.max(0, settings.focus - Math.round((s.recordedMs ?? 0) / MIN))
    return {
      state: {
        ...s,
        phase,
        round,
        endsAt: now + phaseMinutes(phase, settings) * MIN,
        remainingMs: null,
        recordedMs: 0,
        finished: { taskId: s.taskId, minutes: record },
      },
      record,
    }
  }
  // A break ended: the next focus round starts by itself, or waits for Start.
  if (settings.autoStart !== false) {
    return { state: { ...s, phase: 'focus', endsAt: now + settings.focus * MIN, remainingMs: null, startedAt: new Date(now).toISOString() }, record: null }
  }
  return { state: { ...s, phase: 'ready', endsAt: null, remainingMs: null, startedAt: null }, record: null }
}

/** "mm:ss" for a number of milliseconds (rounded up, so it never shows 00:00 while running). */
export function formatClock(ms: number): string {
  const total = Math.ceil(ms / 1000)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

/**
 * Pomodoros added by hand (done without the timer): when each one started.
 * The first at `date` + `time` (local time), the next ones after it, each
 * `minutes` long with a short break in between. ISO strings, oldest first.
 */
export function manualStarts(date: string, time: string, count: number, minutes: number, breakMinutes: number): string[] {
  const first = new Date(`${date}T${time}:00`).getTime()
  const n = Math.max(1, Math.min(20, Math.round(count)))
  return Array.from({ length: n }, (_, i) => new Date(first + i * (minutes + breakMinutes) * 60_000).toISOString())
}
