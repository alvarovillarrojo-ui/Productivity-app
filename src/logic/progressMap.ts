// Progress map of a subject (Estudios → Progreso, and each subject's page):
// a grid of topics × phases where each cell is not started / half done /
// done, the next step to study, the subject's % and hours, and whether you
// are on pace for its exam's "ready" date.
// Built on logic/examPlan.ts (phaseExpected, phaseState, topicDone,
// phaseProgress, plannedHours, readyDate); nothing is counted twice.
import type { Exam, ExamPeriod, ISODate, StudyPhase, Topic } from '../data/types'
import { isStudyExam, phaseExpected, phaseProgress, phaseState, plannedHours, readyDate, topicDone, type PhaseState } from './examPlan'
import { daysBetween } from './weeks'
import type { StudyBreakdown } from './study'

/** A phase with 0 expected hours in a topic does not apply to it (striped, not counted). */
export const cellApplies = (expected: number | null | undefined): boolean => expected !== 0

/** One tap moves forward (none → half → done → none); going back: done → half → none. */
export function nextCellState(state: PhaseState, dir: 1 | -1 = 1): PhaseState {
  if (dir === 1) return state === 'none' ? 'half' : state === 'half' ? 'done' : 'none'
  return state === 'done' ? 'half' : 'none'
}

export interface Cell {
  topicId: string
  phaseId: string
}

/**
 * The next thing to study: the first cell not done, topic by topic (in their
 * order) and phase by phase. The subject's LAST phase (the mock exam) is only
 * proposed once the topic's other phases are done. Null when all is done or
 * the subject has no phases.
 */
export function nextStep(topics: Topic[], phases: StudyPhase[]): Cell | null {
  if (phases.length === 0) return null
  const last = phases[phases.length - 1]
  for (const t of topics) {
    const exp = phaseExpected(t, phases)
    const open = phases.filter((p) => cellApplies(exp.get(p.id)) && phaseState(t, p.id) !== 'done')
    if (open.length === 0) continue
    const first = open.find((p) => p.id !== last.id)
    if (first) return { topicId: t.id, phaseId: first.id }
    return { topicId: t.id, phaseId: last.id } // only the mock is left
  }
  return null
}

export interface SubjectProgress {
  /** 0–1, by expected hours (half done counts half); by topic average when no hours are known. */
  pct: number
  hoursDone: number
  hoursExpected: number
  /** Topics with no hours known. */
  missing: number
}

export function subjectProgress(topics: Topic[], phases: StudyPhase[]): SubjectProgress {
  const p = phaseProgress(topics, phases)
  const avg = topics.length ? topics.reduce((s, t) => s + topicDone(t, phases), 0) / topics.length : 0
  return { pct: p.expected > 0 ? Math.min(1, p.done / p.expected) : avg, hoursDone: p.done, hoursExpected: p.expected, missing: p.missing }
}

/** The subject's next exam to study for (not class works), from today on. */
export function nextStudyExam(exams: Exam[], subjectId: string, today: ISODate): Exam | null {
  return exams.filter((e) => e.subject_id === subjectId && isStudyExam(e) && e.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null
}

export interface Pace {
  /** Hours you should have done by today, at a steady pace until the ready date. */
  should: number
  /** done − should: positive = ahead. */
  diff: number
  status: 'ahead' | 'behind' | 'onTrack'
}

/** Within this many hours you are "on track". */
export const ON_TRACK_HOURS = 0.5

/**
 * Pace: should = expected × plannedHours(period start, today) / plannedHours(period start, ready).
 * Null without an exam period start (not set up) or without expected hours.
 */
export function pace(input: { expected: number; done: number; period: ExamPeriod | null; today: ISODate; ready: ISODate }): Pace | null {
  const { expected, done, period, today, ready } = input
  if (!period || !period.start || expected <= 0) return null
  const start = period.start
  const total = plannedHours(start, ready, period)
  const upTo = today > ready ? ready : today
  const sofar = today <= start ? 0 : plannedHours(start, upTo, period)
  const ratio = total > 0 ? Math.min(1, sofar / total) : today >= ready ? 1 : 0
  const should = Math.round(expected * ratio * 10) / 10
  const diff = Math.round((done - should) * 10) / 10
  return { should, diff, status: Math.abs(diff) < ON_TRACK_HOURS ? 'onTrack' : diff > 0 ? 'ahead' : 'behind' }
}

/** Days from today to the exam's ready date (negative = already past). */
export const daysToReady = (exam: Pick<Exam, 'date' | 'ready_days_before'>, today: ISODate): number => daysBetween(today, readyDate(exam))

/**
 * Hours really logged that the progress map counts: those on topics and on
 * study exams (midterm, final, quiz…). Class works (a case, a project, group
 * work) and hours not linked to anything are left out.
 */
export function mapLoggedHours(b: Pick<StudyBreakdown, 'topics' | 'exams'>, exams: Pick<Exam, 'id' | 'kind'>[]): number {
  let h = 0
  for (const v of b.topics.values()) h += v
  for (const e of exams) if (isStudyExam(e)) h += b.exams.get(e.id) ?? 0
  return Math.round(h * 100) / 100
}
