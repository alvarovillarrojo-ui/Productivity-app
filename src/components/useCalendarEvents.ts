// Calendar events (coloured by area, see logic/areas.ts) + exams (as one-off events), for the Calendar and the Day
// screen's deadlines radar. `subjectOfEvent` tells which subject an exam
// event belongs to, so clicking it can open the subject.
import * as repo from '../data/repo'
import { useLive } from '../data/useLive'
import type { CalendarEvent, EventCategory, Exam, Project, Reminder, Subject } from '../data/types'
import { reminderEvents } from '../logic/reminders'
import { projectDeadlineEvents } from '../logic/projects'
import { useI18n } from '../i18n'
import { deadlineColors, deadlineGroup, examEvents, examIdOfEvent } from '../logic/study'
import { goalColor, REMINDER_COLOR } from './colors'
import { areaColors, resolveEventColor } from '../logic/areas'

export const subjectColorOf = (s: Subject, index: number): string => s.color ?? goalColor(index)

export function useCalendarEvents(): {
  events: CalendarEvent[]
  categories: EventCategory[]
  subjectOfEvent: (id: string) => string | null
} {
  const { t } = useI18n()
  const stored = useLive(repo.listEvents, [], [] as CalendarEvent[])
  const categories = useLive(repo.listCategories, [], [] as EventCategory[])
  // Every event gets its final colour here (area → chosen colour → type); null = grey.
  const areas = areaColors(categories)
  const events = stored.map((e) => ({ ...e, color: resolveEventColor(e, categories, areas) }))
  const exams = useLive(() => repo.listExams(), [], [] as Exam[])
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  // Exams red, quizzes orange, class works blue (or the colours chosen in Options).
  const kindColors = deadlineColors(useLive(() => repo.getSetting('deadlineColors'), [], null))
  const asEvents = examEvents(
    exams.filter((e) => !subjects.find((s) => s.id === e.subject_id)?.archived),
    subjects,
    (k) => t.students.kinds[k],
    (exam) => kindColors[deadlineGroup(exam.kind)],
  )
  const subjectOfEvent = (id: string) => {
    const examId = examIdOfEvent(id)
    return examId ? (exams.find((e) => e.id === examId)?.subject_id ?? null) : null
  }
  // Each open project's deadline (Projects tab).
  const projects = useLive(repo.listProjects, [], [] as Project[])
  const projectEvents = projectDeadlineEvents(projects).map((e) => ({ ...e, color: areas.deadline }))
  // Reminders (made on Home): "🔔 …" on their day.
  const reminders = useLive(repo.listReminders, [], [] as Reminder[])
  const reminderItems = reminderEvents(reminders, REMINDER_COLOR)
  return { events: [...events, ...asEvents, ...projectEvents, ...reminderItems], categories, subjectOfEvent }
}
