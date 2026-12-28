// Students tab calculations. Pure functions, all tested.
//
//   - WEIGHTED AVERAGE of a subject: Σ(grade × weight) ÷ Σ(weight) over the
//     exams that already have a grade. If no weights are given, a simple
//     average. The overall average is the mean of the subjects' averages.
//   - STUDY HOURS of a subject: actual hours of tasks linked to it, plus free
//     pomodoros (no task) given that subject, plus time logged by hand.
//     Pomodoros on a task are already in the task's hours, so they are not
//     counted twice. Each of them can name a topic or an exam/project, which
//     gives the hours per topic and per exam (studyBreakdown).
//   - EXAMS also appear in the calendar and the deadlines radar, as events.
import type { CalendarEvent, Cycle, Deliverable, Exam, FocusSession, ISODate, StudyLog, Subject, Task, Topic } from '../data/types'
import { addDays, cycleEnd, daysBetween, defaultWeek, mondayOf, weekStart } from './weeks'
import { fromMinutes, toMinutes } from './calendar'

/** How long an exam or deliverable lasts when none is set: 1 h. */
export const DEFAULT_EXAM_HOURS = 1

/** When an exam (or one of its dates) ends: its start + its duration (same day at most). */
export const examEndTime = (start: string | null, hours: number | null | undefined): string | null =>
  start ? fromMinutes(toMinutes(start) + Math.max(5, Math.round((hours ?? DEFAULT_EXAM_HOURS) * 60))) : null

export interface GradeSummary {
  /** Weighted average 0–10, or null when nothing is graded yet. */
  average: number | null
  /** % of the final grade already graded (when weights are known). */
  gradedWeight: number
  /** % of the final grade covered by all exams with a weight. */
  totalWeight: number
}

export function subjectGrades(exams: Exam[]): GradeSummary {
  const graded = exams.filter((e) => e.grade !== null)
  const weighted = graded.filter((e) => e.weight !== null && e.weight > 0)
  let average: number | null = null
  if (weighted.length > 0) {
    const w = weighted.reduce((s, e) => s + e.weight!, 0)
    average = weighted.reduce((s, e) => s + e.grade! * e.weight!, 0) / w
  } else if (graded.length > 0) {
    average = graded.reduce((s, e) => s + e.grade!, 0) / graded.length
  }
  return {
    average,
    gradedWeight: weighted.reduce((s, e) => s + e.weight!, 0),
    totalWeight: exams.reduce((s, e) => s + (e.weight ?? 0), 0),
  }
}

/** Mean of the subjects' averages (subjects without grades are left out). */
export function overallAverage(averages: (number | null)[]): number | null {
  const known = averages.filter((a): a is number => a !== null)
  return known.length ? known.reduce((s, a) => s + a, 0) / known.length : null
}

/** Which tasks, pomodoros and logs count (e.g. this week); all by default. */
export interface StudyRange {
  task?: (t: Task) => boolean
  session?: (s: FocusSession) => boolean
  log?: (l: StudyLog) => boolean
}

/** One piece of study time: hours, what it was for, and where it comes from. */
export interface StudyPiece {
  hours: number
  topic_id: string | null
  exam_id: string | null
  /** A task's hours, a free pomodoro or time logged by hand. */
  source: 'task' | 'session' | 'log'
  /** Id of that task, pomodoro or log (to change what it was for). */
  id: string
  /** Its day, when it has one. */
  date: ISODate | null
  /** Task title, pomodoro label or log note ('' if none). */
  title: string
}

/** All study time of a subject, from tasks, free pomodoros and logs. */
function studyPieces(subjectId: string, tasks: Task[], sessions: FocusSession[], logs: StudyLog[], inRange: StudyRange): StudyPiece[] {
  const piece = (
    hours: number,
    x: { id: string; topic_id?: string | null; exam_id?: string | null },
    source: StudyPiece['source'],
    date: ISODate | null,
    title: string,
  ): StudyPiece => ({ hours, topic_id: x.topic_id ?? null, exam_id: x.exam_id ?? null, source, id: x.id, date, title })
  // Pomodoros on a block that name their own subject (a block of several
  // subjects: the one you were on) count for that subject, not the block's.
  const ownMinutes = new Map<string, number>()
  for (const s of sessions) if (s.task_id && s.subject_id && s.own_subject) ownMinutes.set(s.task_id, (ownMinutes.get(s.task_id) ?? 0) + s.minutes)
  return [
    ...tasks
      .filter((t) => t.subject_id === subjectId && (inRange.task?.(t) ?? true))
      .map((t) => piece(Math.max(0, (t.actual_hours ?? 0) - (ownMinutes.get(t.id) ?? 0) / 60), t, 'task', t.planned_date ?? null, t.title)),
    ...sessions
      .filter((s) => (s.task_id === null || s.own_subject) && s.subject_id === subjectId && (inRange.session?.(s) ?? true))
      .map((s) => piece(s.minutes / 60, s, 'session', s.date, s.task_title ?? '')),
    ...logs.filter((l) => l.subject_id === subjectId && (inRange.log?.(l) ?? true)).map((l) => piece(l.hours, l, 'log', l.date, l.note)),
  ]
}

/** The periods the Students tab can show hours for. */
export const STUDY_RANGES = ['week', 'cycle', 'all'] as const
export type StudyRangeKind = (typeof STUDY_RANGES)[number]
export const DEFAULT_STUDY_RANGE: StudyRangeKind = 'all'

/**
 * Which study time counts for a period:
 *   - week: tasks dated this week (or undated tasks of the cycle's current
 *     week), pomodoros and logs of this week (Monday–Sunday);
 *   - cycle: tasks of the active cycle, pomodoros and logs between its first
 *     and last day (with no active cycle: everything);
 *   - all: everything.
 */
export function studyRangeFor(kind: StudyRangeKind, today: ISODate, cycle: Pick<Cycle, 'id' | 'start_date' | 'length_weeks'> | null): StudyRange {
  if (kind === 'week') {
    const monday = mondayOf(today)
    const sunday = addDays(monday, 6)
    const week = cycle ? defaultWeek(cycle, today) : 0
    const inDates = (d: ISODate) => d >= monday && d <= sunday
    return {
      task: (t) => (t.planned_date ? inDates(t.planned_date) : !!cycle && t.cycle_id === cycle.id && t.week_number === week),
      session: (s) => inDates(s.date),
      log: (l) => inDates(l.date),
    }
  }
  if (kind === 'cycle' && cycle) {
    const end = cycleEnd(cycle)
    const inDates = (d: ISODate) => d >= cycle.start_date && d <= end
    return { task: (t) => t.cycle_id === cycle.id, session: (s) => inDates(s.date), log: (l) => inDates(l.date) }
  }
  return {}
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Study hours of a subject. `inRange` decides which tasks/sessions/logs count
 * (e.g. this week); by default all of them.
 */
export function studyHours(subjectId: string, tasks: Task[], sessions: FocusSession[], inRange: StudyRange = {}, logs: StudyLog[] = []): number {
  return round2(studyPieces(subjectId, tasks, sessions, logs, inRange).reduce((s, p) => s + p.hours, 0))
}

export interface StudyBreakdown {
  /** Hours per topic id (only topics that still exist). */
  topics: Map<string, number>
  /** Hours per exam/project id (only ones that still exist). */
  exams: Map<string, number>
  /** Hours not linked to a topic or exam (or linked to a deleted one). */
  general: number
  total: number
}

/** A subject's study hours split by topic and by exam/project. */
export function studyBreakdown(
  subjectId: string,
  topics: Topic[],
  exams: Exam[],
  tasks: Task[],
  sessions: FocusSession[],
  logs: StudyLog[],
  inRange: StudyRange = {},
): StudyBreakdown {
  const topicIds = new Set(topics.map((t) => t.id))
  const examIds = new Set(exams.map((e) => e.id))
  const r: StudyBreakdown = { topics: new Map(), exams: new Map(), general: 0, total: 0 }
  const add = (m: Map<string, number>, id: string, h: number) => m.set(id, round2((m.get(id) ?? 0) + h))
  for (const p of studyPieces(subjectId, tasks, sessions, logs, inRange)) {
    if (p.hours <= 0) continue
    r.total += p.hours
    if (p.topic_id && topicIds.has(p.topic_id)) add(r.topics, p.topic_id, p.hours)
    else if (p.exam_id && examIds.has(p.exam_id)) add(r.exams, p.exam_id, p.hours)
    else r.general += p.hours
  }
  r.total = round2(r.total)
  r.general = round2(r.general)
  return r
}

/**
 * The pieces of study time behind each line of "Hours by topic and exam"
 * (key = topic id, exam id or 'general', as in studyBreakdown), newest first,
 * so each one can be moved to another topic or exam.
 */
export function studyEntries(
  subjectId: string,
  topics: Pick<Topic, 'id'>[],
  exams: Pick<Exam, 'id'>[],
  tasks: Task[],
  sessions: FocusSession[],
  logs: StudyLog[],
  inRange: StudyRange = {},
): Map<string, StudyPiece[]> {
  const topicIds = new Set(topics.map((t) => t.id))
  const examIds = new Set(exams.map((e) => e.id))
  const r = new Map<string, StudyPiece[]>()
  for (const p of studyPieces(subjectId, tasks, sessions, logs, inRange)) {
    if (p.hours <= 0) continue
    const key = p.topic_id && topicIds.has(p.topic_id) ? p.topic_id : p.exam_id && examIds.has(p.exam_id) ? p.exam_id : 'general'
    r.set(key, [...(r.get(key) ?? []), p])
  }
  for (const list of r.values()) list.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  return r
}

/** What a piece of study was for, as one value for a <select>: "topic:id", "exam:id" or "". */
export const studyTargetKey = (x: { topic_id?: string | null; exam_id?: string | null }): string =>
  x.topic_id ? `topic:${x.topic_id}` : x.exam_id ? `exam:${x.exam_id}` : ''

/** The opposite of studyTargetKey. */
export function parseStudyTarget(key: string): { topic_id: string | null; exam_id: string | null } {
  const [kind, id] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
  return { topic_id: kind === 'topic' && id ? id : null, exam_id: kind === 'exam' && id ? id : null }
}

/** One date of an exam: its main date, or one of its deliverables. */
export interface ExamDate {
  exam: Exam
  date: ISODate
  start_time: string | null
  /** The deliverable (e.g. "Presentation"), or null for the main date. */
  deliverable: Deliverable | null
}

/** All dates of these exams (main dates + deliverables), soonest first. */
export function examDates(exams: Exam[]): ExamDate[] {
  return exams
    .flatMap((exam) => [
      { exam, date: exam.date, start_time: exam.start_time, deliverable: null },
      ...(exam.deliverables ?? []).map((d) => ({ exam, date: d.date, start_time: d.start_time, deliverable: d })),
    ])
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start_time ?? '').localeCompare(b.start_time ?? ''))
}

/** The next exam date (or deliverable) on or after today, with days left. */
export function nextExam(exams: Exam[], today: ISODate): (ExamDate & { daysLeft: number }) | null {
  const next = examDates(exams).find((d) => d.date >= today)
  return next ? { ...next, daysLeft: daysBetween(today, next.date) } : null
}

/** Topics still marked difficult (not yet mastered). */
export const difficultTopics = (topics: Topic[]): Topic[] => topics.filter((t) => t.difficult && t.status !== 'mastered')

/** Share of topics mastered, 0–1 (null when there are no topics). */
export function topicProgress(topics: Topic[]): number | null {
  return topics.length ? topics.filter((t) => t.status === 'mastered').length / topics.length : null
}

/** Prefix of the calendar-event id of an exam (so the calendar can open the subject). */
export const EXAM_EVENT_PREFIX = 'exam:'

/** The calendar-event id of an exam date: "exam:<examId>" or "exam:<examId>:<deliverableId>". */
export const examEventId = (examId: string, deliverableId?: string): string =>
  deliverableId ? `${EXAM_EVENT_PREFIX}${examId}:${deliverableId}` : `${EXAM_EVENT_PREFIX}${examId}`

/** The exam id inside an exam event id (null for ordinary events). */
export const examIdOfEvent = (eventId: string): string | null =>
  eventId.startsWith(EXAM_EVENT_PREFIX) ? eventId.slice(EXAM_EVENT_PREFIX.length).split(':')[0] : null

/**
 * Exams (and each project deliverable) as one-off calendar events, 1 h by
 * default, so the calendar and the deadlines radar show them. Titles:
 * "Corporate Finance · Final", "Strategy · Group work — Presentation".
 */
/** `color(exam, isDeliverable)`: e.g. the Exams or Deadlines colour (logic/areas.ts). */
export function examEvents(exams: Exam[], subjects: Subject[], kindLabel: (k: Exam['kind']) => string, color: (exam: Exam, isDeliverable: boolean) => string): CalendarEvent[] {
  const byId = new Map(subjects.map((s) => [s.id, s]))
  return examDates(exams).flatMap(({ exam: e, date, start_time, deliverable }) => {
    const subject = byId.get(e.subject_id)
    if (!subject) return []
    // The type always goes first: "Proyecto · Finanzas · Entrega 1".
    const name = DEADLINE_ICONS[deadlineGroup(e.kind)] + ' ' + [kindLabel(e.kind), subject.name, e.title].filter(Boolean).join(' · ')
    return [
      {
        id: examEventId(e.id, deliverable?.id),
        title: deliverable ? `${name} — ${deliverable.title || '…'}` : name,
        date,
        start_time,
        end_time: examEndTime(start_time, deliverable ? deliverable.duration_hours : e.duration_hours),
        repeat_weekly: false,
        kind: 'deadline' as const,
        repeat_until: null,
        notes: '',
        color: color(e, Boolean(deliverable)),
        created_at: e.created_at,
        updated_at: e.updated_at,
      },
    ]
  })
}

// ---------- exams vs quizzes vs class works (colour and icon) ----------

/** How a deadline looks: a sit-down exam, a quiz, or a class work (assignment, project, group work). */
export type DeadlineGroup = 'exam' | 'quiz' | 'work'
export const DEADLINE_GROUPS: DeadlineGroup[] = ['exam', 'quiz', 'work']
export const deadlineGroup = (kind: Exam['kind']): DeadlineGroup =>
  kind === 'quiz' ? 'quiz' : isClassWork({ kind }) ? 'work' : 'exam'
export const DEADLINE_ICONS: Record<DeadlineGroup, string> = { exam: '📖', quiz: '❓', work: '📝' }
/** Default colours (the user can change them in Options): red, orange, blue. */
export const DEFAULT_DEADLINE_COLORS: Record<DeadlineGroup, string> = { exam: '#dc2626', quiz: '#ea580c', work: '#2563eb' }
/** The chosen colours, with defaults for any not chosen. */
export const deadlineColors = (saved: Partial<Record<DeadlineGroup, string>> | null | undefined): Record<DeadlineGroup, string> => ({
  ...DEFAULT_DEADLINE_COLORS,
  ...Object.fromEntries(Object.entries(saved ?? {}).filter(([, v]) => typeof v === 'string' && v)),
})

// ---------- class works (Studies + Home: "Upcoming class works") ----------

/** Graded work that is not a sit-down exam: assignments, projects, group work. */
export const isClassWork = (exam: Pick<Exam, 'kind'>): boolean =>
  exam.kind === 'assignment' || exam.kind === 'project' || exam.kind === 'group'

export interface ClassWork {
  exam: Exam
  subject: Subject
  /** Its dates still to come (main date and deliverables), nearest first. */
  dates: ExamDate[]
  /** Days until the nearest of them. */
  daysLeft: number
}

/**
 * The class works of active subjects with a date still to come, nearest
 * first. `withinDays` keeps only those whose next date is at most that many
 * days away (null = all).
 */
export function upcomingClassWorks(exams: Exam[], subjects: Subject[], today: ISODate, withinDays: number | null): ClassWork[] {
  return exams
    .filter(isClassWork)
    .flatMap((exam) => {
      const subject = subjects.find((s) => s.id === exam.subject_id && !s.archived)
      const dates = examDates([exam]).filter((d) => d.date >= today)
      if (!subject || dates.length === 0) return []
      const daysLeft = daysBetween(today, dates[0].date)
      return withinDays === null || daysLeft <= withinDays ? [{ exam, subject, dates, daysLeft }] : []
    })
    .sort((a, b) => a.daysLeft - b.daysLeft || (a.dates[0].start_time ?? '').localeCompare(b.dates[0].start_time ?? ''))
}

// ---------- one colour per subject ----------

/** Colours given to subjects automatically: the picker's colours without the greys and black. */
export const SUBJECT_PALETTE = [
  '#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#6250d6', '#e34948',
  '#0891b2', '#93c5fd', '#1e3a8a', '#06b6d4', '#14b8a6', '#86efac', '#65a30d', '#facc15',
  '#f59e0b', '#fdba74', '#c2410c', '#fca5a5', '#991b1b', '#f472b6', '#be185d', '#c4b5fd',
  '#7c3aed', '#a16207', '#78350f',
]

/**
 * Colours to give so that every subject has its own: subjects without a colour
 * (and, with `fixRepeats`, the later of two with the same colour) get the first
 * palette colour nobody uses yet (once all are used, they start again).
 * Subjects in their order; returns id → new colour, only for those that change.
 */
export function distinctSubjectColors(
  subjects: { id: string; color: string | null }[],
  fixRepeats: boolean,
  palette: string[] = SUBJECT_PALETTE,
): Record<string, string> {
  const used = new Set<string>()
  const keep = new Set<string>()
  for (const s of subjects) {
    const c = s.color?.toLowerCase()
    if (!c) continue
    if (used.has(c) && fixRepeats) continue
    used.add(c)
    keep.add(s.id)
  }
  const out: Record<string, string> = {}
  let round = 0
  for (const s of subjects) {
    if (keep.has(s.id) || (s.color && !fixRepeats)) continue
    let next = palette.find((c) => !used.has(c.toLowerCase()))
    if (!next) {
      next = palette[round % palette.length]
      round++
    }
    used.add(next.toLowerCase())
    out[s.id] = next
  }
  return out
}

// ---------- hours per subject in a week (plan and done) ----------

/** Study time of week `week` of the cycle: its tasks, and pomodoros/logs Monday–Sunday. */
export function weekRange(cycle: Pick<Cycle, 'id' | 'start_date' | 'length_weeks'>, week: number): StudyRange {
  const monday = weekStart(cycle, week)
  const sunday = addDays(monday, 6)
  const inDates = (d: ISODate) => d >= monday && d <= sunday
  return {
    task: (t) => (t.planned_date ? inDates(t.planned_date) : t.cycle_id === cycle.id && t.week_number === week),
    session: (s) => inDates(s.date),
    log: (l) => inDates(l.date),
  }
}

/** A task's subject lines (repeats kept): its own subject items, or its subject(s). */
const subjectLinesOf = (t: Task): string[] =>
  t.subject_items?.length ? t.subject_items.map((x) => x.subject_id) : [t.subject_id ?? null, ...(t.subject_ids ?? [])].filter((x): x is string => !!x)

/**
 * Hours PLANNED for each subject in a list of tasks (one week): each task's or
 * block's planned hours, shared equally between its subject lines (a block
 * with no subject of its own: between the subjects of the tasks inside). A task
 * inside a block of the list doesn't count again (its block does).
 */
export function plannedSubjectHours(weekTasks: Task[]): Record<string, number> {
  const ids = new Set(weekTasks.map((t) => t.id))
  const out: Record<string, number> = {}
  for (const t of weekTasks) {
    if (t.block_id && ids.has(t.block_id)) continue
    const h = t.planned_hours ?? 0
    if (h <= 0) continue
    let lines = subjectLinesOf(t)
    if (!lines.length && t.kind === 'block') lines = [...new Set(weekTasks.filter((x) => x.block_id === t.id).flatMap(subjectLinesOf))]
    for (const s of lines) out[s] = round2((out[s] ?? 0) + h / lines.length)
  }
  return out
}
