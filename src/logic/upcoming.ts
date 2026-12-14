// "What's coming" (Home): exams, class works, projects and other deadlines,
// in one list, nearest first, with filters you choose:
//   - how far ahead (days, or all)
//   - what: exams / class works (assignments, projects, group work, each of
//     their dates) / your projects (their deadline) / other deadlines
//     (calendar events of type "deadline")
//   - subject: exams and works of that subject, projects linked to it
//   - goal of the cycle: projects whose tactic belongs to that goal, and the
//     exams/works those projects are linked to
// Subjects that are archived and finished projects are left out.
import type { CalendarEvent, Deliverable, Exam, ISODate, Project, Subject } from '../data/types'
import { eventDates } from './calendar'
import { deadlineGroup } from './study'
import { addDays, daysBetween } from './weeks'

export const UPCOMING_TYPES = ['exam', 'quiz', 'work', 'project', 'deadline'] as const
export type UpcomingType = (typeof UPCOMING_TYPES)[number]

export interface UpcomingFilter {
  /** Days ahead; null = all. */
  range: number | null
  types: UpcomingType[]
  subjectId: string | null
  goalId: string | null
}

export const DEFAULT_UPCOMING_FILTER: UpcomingFilter = { range: 21, types: [...UPCOMING_TYPES], subjectId: null, goalId: null }

/** How far "all" looks for repeating deadline events. */
const ALL_DAYS = 366

export interface UpcomingItem {
  key: string
  type: UpcomingType
  date: ISODate
  time: string | null
  daysLeft: number
  subjectId: string | null
  /** The goals it is linked to (through a project's tactic). */
  goalIds: string[]
  exam?: Exam
  deliverable?: Deliverable | null
  project?: Project
  event?: CalendarEvent
}

export interface UpcomingSources {
  exams: Exam[]
  subjects: Subject[]
  projects: Project[]
  /** Your own calendar events (not the exam/project ones). */
  events: CalendarEvent[]
  /** tactic id → goal id */
  tacticGoal: Map<string, string>
}

/** Everything still to come (from today on), nearest first. */
export function upcomingItems(src: UpcomingSources, today: ISODate): UpcomingItem[] {
  const active = new Set(src.subjects.filter((s) => !s.archived).map((s) => s.id))
  const openProjects = src.projects.filter((p) => p.status === 'active')
  const goalOf = (p: Project) => (p.tactic_id ? src.tacticGoal.get(p.tactic_id) : undefined)
  const examGoals = (examId: string) =>
    [...new Set(openProjects.filter((p) => p.exam_id === examId).map(goalOf).filter((g): g is string => Boolean(g)))]
  const item = (x: Omit<UpcomingItem, 'daysLeft'>): UpcomingItem => ({ ...x, daysLeft: daysBetween(today, x.date) })

  const fromExams = src.exams
    .filter((e) => active.has(e.subject_id))
    .flatMap((exam) => {
      const type: UpcomingType = deadlineGroup(exam.kind)
      const goalIds = examGoals(exam.id)
      const dates = [
        { date: exam.date, time: exam.start_time, deliverable: null as Deliverable | null },
        ...(exam.deliverables ?? []).map((d) => ({ date: d.date, time: d.start_time, deliverable: d })),
      ]
      return dates
        .filter((d) => d.date >= today)
        .map((d) => item({ key: `exam:${exam.id}:${d.deliverable?.id ?? ''}`, type, date: d.date, time: d.time, subjectId: exam.subject_id, goalIds, exam, deliverable: d.deliverable }))
    })

  const fromProjects = openProjects
    .filter((p) => p.deadline && p.deadline >= today)
    .map((p) => {
      const goal = goalOf(p)
      return item({ key: `project:${p.id}`, type: 'project', date: p.deadline!, time: null, subjectId: p.subject_id, goalIds: goal ? [goal] : [], project: p })
    })

  const fromEvents = src.events
    .filter((e) => e.kind === 'deadline')
    .flatMap((e) =>
      eventDates(e, today, addDays(today, ALL_DAYS)).map((date) =>
        item({ key: `event:${e.id}:${date}`, type: 'deadline', date, time: e.start_time, subjectId: null, goalIds: [], event: e }),
      ),
    )

  return [...fromExams, ...fromProjects, ...fromEvents].sort(
    (a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? '') || a.key.localeCompare(b.key),
  )
}

/**
 * The saved filter's types. Filters saved before quizzes had their own chip
 * (no `v`) show quizzes whenever they showed exams.
 */
export function savedTypes(saved: { types?: string[]; v?: number } | null | undefined): UpcomingType[] {
  const types = saved?.types ?? [...UPCOMING_TYPES]
  const withQuiz = saved && !saved.v && types.includes('exam') ? [...types, 'quiz'] : types
  return UPCOMING_TYPES.filter((x) => withQuiz.includes(x))
}

/** Keeps the items that match the filter. */
export function filterUpcoming(items: UpcomingItem[], f: UpcomingFilter): UpcomingItem[] {
  return items.filter(
    (x) =>
      (f.range === null || x.daysLeft <= f.range) &&
      f.types.includes(x.type) &&
      (f.subjectId === null || x.subjectId === f.subjectId) &&
      (f.goalId === null || x.goalIds.includes(f.goalId)),
  )
}
