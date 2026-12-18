// Exam period: phases, hours left, hours available and the traffic light.
// Pure functions, all tested (examPlan.test.ts).
//
//   - PHASES: each subject has its own list ("1ª vuelta", "Repaso"…). A
//     phase's weight is a % of the topic's work; phases without a weight
//     share what is left equally (none with a weight → all equal).
//     Topic progress = sum of the (normalised) weights of the phases done.
//     Without phases, the status set by hand gives it: 0 / ½ / 1.
//   - HOURS LEFT of a topic = estimated hours × (1 − progress).
//   - READY DATE of an exam = exam date − ready_days_before (default 3).
//     All risk is measured against it, not the exam date.
//   - HOURS AVAILABLE = hours planned per day (weekday/weekend/exceptions)
//     from today up to the day before the ready date, × the margin factor
//     (your real execution of the last 4 weeks, 50–95 %, or set by hand).
//   - FEASIBILITY (earliest deadline first): going through the exams by
//     ready date, the hours available up to each one must cover the hours
//     left of it and of every earlier one. A topic in two exams counts once,
//     in the earliest. Light: green ≥ 115 %, amber 100–115 %, red below.
import type { Exam, ExamPeriod, ISODate, StudyPhase, Subject, Task, Topic, TopicStatus } from '../data/types'
import type { Execution } from './metrics'
import { sumExecution } from './metrics'
import { isClassWork } from './study'
import { addDays, daysBetween, weekday } from './weeks'

/** Phases of a new subject. */
export const DEFAULT_PHASE_NAMES = ['1ª vuelta', 'Repaso', 'Simulacro']
export const DEFAULT_READY_DAYS = 3
export const MARGIN_MIN = 0.5
export const MARGIN_MAX = 0.95
/** Margin used when there is no execution data yet. */
export const MARGIN_FALLBACK = 0.8
export const GREEN_RATIO = 1.15

export const DEFAULT_EXAM_PERIOD: ExamPeriod = { start: null, weekday_hours: 6, weekend_hours: 4, exceptions: {}, margin: null }

const round1 = (n: number) => Math.round(n * 10) / 10

/** The subject's phases (empty when it has none). */
export const phasesOf = (subject: Pick<Subject, 'phases'> | undefined | null): StudyPhase[] => subject?.phases ?? []

/** Each phase's share of a topic's work (0–1, adding up to 1). */
export function phaseShares(phases: StudyPhase[]): Map<string, number> {
  const shares = new Map<string, number>()
  if (phases.length === 0) return shares
  const given = phases.filter((p) => p.weight !== null && p.weight > 0)
  const without = phases.filter((p) => !(p.weight !== null && p.weight > 0))
  const givenSum = given.reduce((s, p) => s + p.weight!, 0)
  // Phases without a weight share what is left of 100 % (or one equal part each when nothing is left).
  const each = without.length ? (givenSum < 100 ? (100 - givenSum) / without.length : givenSum / phases.length) : 0
  const total = givenSum + each * without.length
  for (const p of given) shares.set(p.id, p.weight! / total)
  for (const p of without) shares.set(p.id, each / total)
  return shares
}

/** A phase of a topic: not started, half done or done. */
export type PhaseState = 'none' | 'half' | 'done'

export function phaseState(topic: Pick<Topic, 'phases_done' | 'phases_half'>, phaseId: string): PhaseState {
  if ((topic.phases_done ?? []).includes(phaseId)) return 'done'
  return (topic.phases_half ?? []).includes(phaseId) ? 'half' : 'none'
}

/** How much a phase counts: done 1, half done ½, else 0. */
export const phaseCredit = (topic: Pick<Topic, 'phases_done' | 'phases_half'>, phaseId: string): number => {
  const s = phaseState(topic, phaseId)
  return s === 'done' ? 1 : s === 'half' ? 0.5 : 0
}

type TopicProgressFields = Pick<Topic, 'status' | 'phases_done'> & Partial<Pick<Topic, 'phases_half' | 'estimated_hours' | 'phase_hours'>>

/**
 * How much each phase weighs in a topic: its expected hours when every phase
 * has them, else its share of the weights. A phase with 0 expected hours does
 * not apply to that topic (weight 0). Adds up to 1 (or nothing applies).
 */
export function phaseWeights(topic: Partial<Pick<Topic, 'estimated_hours' | 'phase_hours'>>, phases: StudyPhase[]): Map<string, number> {
  const exp = phaseExpected({ estimated_hours: topic.estimated_hours ?? null, phase_hours: topic.phase_hours ?? null }, phases)
  const shares = phaseShares(phases)
  const applies = phases.filter((p) => exp.get(p.id) !== 0)
  const byHours = applies.length > 0 && applies.every((p) => (exp.get(p.id) ?? null) !== null)
  const raw = new Map(applies.map((p) => [p.id, byHours ? exp.get(p.id)! : (shares.get(p.id) ?? 0)]))
  const total = [...raw.values()].reduce((s, v) => s + v, 0)
  const result = new Map<string, number>()
  for (const p of phases) result.set(p.id, total > 0 ? (raw.get(p.id) ?? 0) / total : 0)
  return result
}

/** How much of a topic is done, 0–1 (half-done phases count half). */
export function topicDone(topic: TopicProgressFields, phases: StudyPhase[]): number {
  if (phases.length === 0) return topic.status === 'mastered' ? 1 : topic.status === 'progress' ? 0.5 : 0
  let sum = 0
  for (const [id, w] of phaseWeights(topic, phases)) sum += w * phaseCredit(topic, id)
  return Math.min(1, sum)
}

/** The topic's status: from its phases when the subject has some, else as set by hand. */
export function topicStatus(topic: Pick<Topic, 'status' | 'phases_done'> & Partial<Pick<Topic, 'phases_half'>>, phases: StudyPhase[]): TopicStatus {
  if (phases.length === 0) return topic.status
  const ids = new Set(phases.map((p) => p.id))
  const done = (topic.phases_done ?? []).filter((id) => ids.has(id)).length
  const half = (topic.phases_half ?? []).filter((id) => ids.has(id)).length
  return done + half === 0 ? 'todo' : done >= phases.length ? 'mastered' : 'progress'
}

type TopicHoursFields = Pick<Topic, 'status' | 'phases_done' | 'estimated_hours' | 'phase_hours'> & Partial<Pick<Topic, 'phases_half'>>

/**
 * Expected hours of each phase of a topic: the hours given for that phase
 * (phase_hours), else its share of the topic's estimate; null = unknown.
 */
export function phaseExpected(topic: Pick<Topic, 'estimated_hours' | 'phase_hours'>, phases: StudyPhase[]): Map<string, number | null> {
  const shares = phaseShares(phases)
  const own = topic.phase_hours ?? {}
  const est = topic.estimated_hours ?? null
  const result = new Map<string, number | null>()
  for (const p of phases) {
    const given = own[p.id]
    result.set(p.id, typeof given === 'number' ? given : est === null ? null : Math.round(est * (shares.get(p.id) ?? 0) * 100) / 100)
  }
  return result
}

/** Does the topic have hours given per phase? */
export const hasPhaseHours = (topic: Pick<Topic, 'phase_hours'>, phases: StudyPhase[]): boolean =>
  phases.some((p) => typeof topic.phase_hours?.[p.id] === 'number')

/** Hours the whole topic needs (null = no estimate): the sum of its phases, or estimated_hours. */
export function topicEstimate(topic: Pick<Topic, 'estimated_hours' | 'phase_hours'>, phases: StudyPhase[]): number | null {
  if (!hasPhaseHours(topic, phases)) return topic.estimated_hours ?? null
  let sum = 0
  for (const h of phaseExpected(topic, phases).values()) sum += h ?? 0
  return round1(sum)
}

/** Hours still needed for a topic (null = no estimate): the expected hours of the phases not done yet. */
export function topicHoursLeft(topic: TopicHoursFields, phases: StudyPhase[]): number | null {
  if (phases.length === 0 || !hasPhaseHours(topic, phases)) {
    if (topic.estimated_hours === null || topic.estimated_hours === undefined) return null
    return round1(topic.estimated_hours * (1 - topicDone(topic, phases)))
  }
  let left = 0
  for (const [id, h] of phaseExpected(topic, phases)) left += (h ?? 0) * (1 - phaseCredit(topic, id))
  return round1(left)
}

/** A topic's phase data without the phases that no longer exist. */
export function keepPhases(
  topic: Pick<Topic, 'phases_done' | 'phase_hours' | 'phase_notes'> & Partial<Pick<Topic, 'phases_half'>>,
  ids: Set<string>,
): Pick<Topic, 'phases_done' | 'phases_half' | 'phase_hours' | 'phase_notes'> {
  const pick = <V>(r: Record<string, V> | null | undefined) => (r ? Object.fromEntries(Object.entries(r).filter(([id]) => ids.has(id))) : (r ?? null))
  return {
    phases_done: (topic.phases_done ?? []).filter((id) => ids.has(id)),
    phases_half: (topic.phases_half ?? []).filter((id) => ids.has(id)),
    phase_hours: pick(topic.phase_hours),
    phase_notes: pick(topic.phase_notes),
  }
}

export interface PhaseRow {
  phase: StudyPhase
  /** Expected hours of this phase over all the topics (known ones). */
  expected: number
  /** Expected hours of the topics where this phase is ticked (half done counts half). */
  done: number
  /** Topics with this phase done (half done counts ½), out of the topics it applies to (not 0 h). */
  topicsDone: number
  topics: number
  /** Topics with no hours known for this phase. */
  missing: number
}

/** "How am I doing" by phase for a subject: expected vs done, and the totals. */
export function phaseProgress(topics: TopicHoursFields[], phases: StudyPhase[]): { rows: PhaseRow[]; expected: number; done: number; missing: number } {
  const rows: PhaseRow[] = phases.map((phase) => ({ phase, expected: 0, done: 0, topicsDone: 0, topics: 0, missing: 0 }))
  for (const t of topics) {
    const exp = phaseExpected(t, phases)
    for (const r of rows) {
      const h = exp.get(r.phase.id) ?? null
      if (h === 0) continue // this phase does not apply to this topic
      const credit = phaseCredit(t, r.phase.id)
      r.topics++
      r.topicsDone += credit
      if (h === null) r.missing++
      else {
        r.expected += h
        r.done += h * credit
      }
    }
  }
  for (const r of rows) {
    r.expected = round1(r.expected)
    r.done = round1(r.done)
  }
  const missing = topics.filter((t) => topicEstimate(t, phases) === null).length
  return { rows, expected: round1(rows.reduce((s, r) => s + r.expected, 0)), done: round1(rows.reduce((s, r) => s + r.done, 0)), missing }
}

/** Open (not resolved) weak points of a topic. */
export const openWeakPoints = (topic: Pick<Topic, 'weak_points'>): number => (topic.weak_points ?? []).filter((w) => !w.resolved).length

/** The topics an exam covers: its list, or all the subject's topics. */
export function examTopics(exam: Pick<Exam, 'subject_id' | 'topic_ids'>, topics: Topic[]): Topic[] {
  const own = topics.filter((t) => t.subject_id === exam.subject_id)
  if (!exam.topic_ids || exam.topic_ids.length === 0) return own
  const ids = new Set(exam.topic_ids)
  return own.filter((t) => ids.has(t.id))
}

/** The day you want to be ready for an exam. */
export const readyDate = (exam: Pick<Exam, 'date' | 'ready_days_before'>): ISODate =>
  addDays(exam.date, -(exam.ready_days_before ?? DEFAULT_READY_DAYS))

/** Exams that need studying (not assignments, projects or group work). */
export const isStudyExam = (exam: Pick<Exam, 'kind'>): boolean => !isClassWork(exam)

/** Hours planned to study on one day (before the period starts: 0). */
export function plannedHoursOn(date: ISODate, period: ExamPeriod): number {
  if (period.start && date < period.start) return 0
  const exception = period.exceptions[date]
  if (exception !== undefined) return exception
  return weekday(date) >= 6 ? period.weekend_hours : period.weekday_hours
}

/** Hours planned from `from` up to the day before `until` (0 if `until` ≤ `from`). */
export function plannedHours(from: ISODate, until: ISODate, period: ExamPeriod): number {
  let sum = 0
  for (let d = from; d < until; d = addDays(d, 1)) sum += plannedHoursOn(d, period)
  return sum
}

export interface Margin {
  /** The factor used, 0–1. */
  factor: number
  /** Where it comes from. */
  source: 'manual' | 'execution' | 'fallback'
  /** Your execution of the last weeks (before the 50–95 % limits), when known. */
  execution: number | null
  /** How many weeks it was measured over. */
  weeks: number
}

/**
 * The margin factor: set by hand, or your execution over the last (up to) 4
 * weeks that have something counted, kept between 50 % and 95 %.
 * `weeks` are the cycle's weeks in order, up to and including this one.
 */
export function marginFactor(period: Pick<ExamPeriod, 'margin'>, weeks: Execution[]): Margin {
  const measured = weeks.filter((w) => w.counted > 0).slice(-4)
  const pct = measured.length ? sumExecution(measured).pct : null
  if (period.margin !== null && period.margin !== undefined) {
    return { factor: Math.min(1, Math.max(0, period.margin)), source: 'manual', execution: pct, weeks: measured.length }
  }
  if (pct === null) return { factor: MARGIN_FALLBACK, source: 'fallback', execution: null, weeks: 0 }
  return { factor: Math.min(MARGIN_MAX, Math.max(MARGIN_MIN, pct)), source: 'execution', execution: pct, weeks: measured.length }
}

export type Light = 'green' | 'amber' | 'red' | 'done' | 'past'

export interface ExamRow {
  exam: Exam
  ready: ISODate
  /** Days from today to the ready date (negative = already passed). */
  daysToReady: number
  /** Hours left of the topics this exam counts (shared topics only in the earliest exam). */
  hoursLeft: number
  /** Topics covered that have no estimate (so hours left is too low). */
  missingEstimates: number
  /** The exam has no topics yet: it can't be "done" (amber until you add them). */
  noTopics: boolean
  /** Real hours available from today to its ready date (with the margin). */
  available: number
  /** Progress of its topics by phases, 0–1 (null = no topics). */
  progress: number | null
  openWeak: number
  /** Running totals in ready-date order (earliest-deadline-first). */
  cumLeft: number
  cumAvailable: number
  /** cumAvailable ÷ cumLeft (null when nothing is left). */
  ratio: number | null
  light: Light
  /** Hours short (red only). */
  short: number
}

export interface ExamPlanInput {
  exams: Exam[]
  subjects: Subject[]
  topics: Topic[]
  period: ExamPeriod
  factor: number
  today: ISODate
}

/** The exam period table: one row per exam to study for, by ready date. */
export function examPlan({ exams, subjects, topics, period, factor, today }: ExamPlanInput): ExamRow[] {
  const phases = new Map(subjects.map((s) => [s.id, phasesOf(s)]))
  const ph = (t: Topic) => phases.get(t.subject_id) ?? []
  const study = exams.filter(isStudyExam).sort((a, b) => readyDate(a).localeCompare(readyDate(b)) || a.date.localeCompare(b.date))
  const counted = new Set<string>()
  const rows: ExamRow[] = []
  let cumLeft = 0
  let cumAvailable = 0
  for (const exam of study) {
    const ready = readyDate(exam)
    const covered = examTopics(exam, topics)
    const progress = covered.length ? covered.reduce((s, t) => s + topicDone(t, ph(t)), 0) / covered.length : null
    const openWeak = covered.reduce((s, t) => s + openWeakPoints(t), 0)
    const base = { exam, ready, daysToReady: daysBetween(today, ready), progress, openWeak, noTopics: covered.length === 0 }
    if (exam.date < today) {
      rows.push({ ...base, hoursLeft: 0, missingEstimates: 0, available: 0, cumLeft, cumAvailable, ratio: null, light: 'past', short: 0 })
      continue
    }
    let hoursLeft = 0
    let missingEstimates = 0
    for (const t of covered) {
      if (counted.has(t.id)) continue
      counted.add(t.id)
      const left = topicHoursLeft(t, ph(t))
      if (left === null) {
        if (topicDone(t, ph(t)) < 1) missingEstimates++
      } else hoursLeft += left
    }
    hoursLeft = round1(hoursLeft)
    const available = round1(plannedHours(today, ready, period) * factor)
    cumLeft = round1(cumLeft + hoursLeft)
    // Hours from today to this ready date: shared by this exam and every earlier one.
    cumAvailable = available
    const ratio = cumLeft > 0 ? cumAvailable / cumLeft : null
    const light: Light = ratio === null ? (missingEstimates || covered.length === 0 ? 'amber' : 'done') : ratio >= GREEN_RATIO ? 'green' : ratio >= 1 ? 'amber' : 'red'
    rows.push({ ...base, hoursLeft, missingEstimates, available, cumLeft, cumAvailable, ratio, light, short: light === 'red' ? round1(cumLeft - cumAvailable) : 0 })
  }
  return rows
}

const RISK: Record<Light, number> = { red: 0, amber: 1, green: 2, done: 3, past: 4 }

/** Rows by risk: red first, then amber, green; within each, the tightest first. */
export function byRisk(rows: ExamRow[]): ExamRow[] {
  return [...rows].sort((a, b) => RISK[a.light] - RISK[b.light] || (a.ratio ?? 99) - (b.ratio ?? 99) || a.ready.localeCompare(b.ready))
}

/** The first red exam: where the hours run out. */
export const firstShort = (rows: ExamRow[]): ExamRow | null => rows.find((r) => r.light === 'red') ?? null

/**
 * Suggested study hours this week per subject: each exam asks for its hours
 * left spread over its days until the ready date (in proportion to the hours
 * planned each day), and the total is cut to the week's real hours if needed.
 */
export function weekSplit(rows: ExamRow[], weekFrom: ISODate, weekTo: ISODate, period: ExamPeriod, factor: number, today: ISODate): Map<string, number> {
  const from = weekFrom > today ? weekFrom : today
  const end = addDays(weekTo, 1)
  const want = new Map<string, number>()
  for (const r of rows) {
    if (r.hoursLeft <= 0 || r.light === 'past') continue
    const total = plannedHours(today, r.ready, period)
    const inWeek = plannedHours(from, r.ready < end ? r.ready : end, period)
    // Ready date already passed but the exam is still ahead: all of it now.
    const share = total > 0 ? inWeek / total : r.ready <= today ? 1 : 0
    const id = r.exam.subject_id
    want.set(id, (want.get(id) ?? 0) + r.hoursLeft * share)
  }
  const capacity = plannedHours(from, end, period) * factor
  const sum = [...want.values()].reduce((s, h) => s + h, 0)
  const scale = sum > capacity && sum > 0 ? capacity / sum : 1
  const out = new Map<string, number>()
  for (const [id, h] of want) {
    const hours = Math.round(h * scale * 2) / 2
    if (hours > 0) out.set(id, hours)
  }
  return out
}

/** New phases for a subject, from names (ids are made by `newId`). */
export function makePhases(names: string[], newId: () => string): StudyPhase[] {
  return names.map((name) => ({ id: newId(), name, weight: null }))
}

/** Title start of the study blocks created from the exam period. */
export const STUDY_BLOCK_MARK = '📚 '

/** Hours per subject already in study blocks of a week (created from here). */
export function studyBlocksPlanned(weekTasks: Pick<Task, 'kind' | 'title' | 'subject_id' | 'planned_hours'>[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const t of weekTasks) {
    if (t.kind !== 'block' || !t.subject_id || !t.title.startsWith(STUDY_BLOCK_MARK)) continue
    out.set(t.subject_id, (out.get(t.subject_id) ?? 0) + (t.planned_hours ?? 0))
  }
  return out
}

/**
 * The study blocks still to create: for each subject, the suggested hours
 * minus what is already planned, cut into sessions of at most `session`
 * hours (the last one shorter; nothing under ½ h).
 */
export function studyBlocksToCreate(split: Map<string, number>, planned: Map<string, number>, session = 2): { subject_id: string; hours: number }[] {
  const out: { subject_id: string; hours: number }[] = []
  for (const [subject_id, hours] of split) {
    let left = Math.round((hours - (planned.get(subject_id) ?? 0)) * 2) / 2
    while (left >= 0.5) {
      const h = Math.min(session, left)
      out.push({ subject_id, hours: h })
      left = Math.round((left - h) * 2) / 2
    }
  }
  return out
}
