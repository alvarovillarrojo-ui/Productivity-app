// "What's coming" (Home): exams, class works, projects and other deadlines in
// one list, with filters (how far ahead, what, subject, goal of the cycle).
// The filters are remembered on this device. Logic: logic/upcoming.ts.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as repo from '../data/repo'
import { useLive } from '../data/useLive'
import type { CalendarEvent, Exam, Goal, Project, Subject, Tactic } from '../data/types'
import { useI18n } from '../i18n'
import { DEFAULT_UPCOMING_FILTER, filterUpcoming, savedTypes, upcomingItems, UPCOMING_TYPES, type UpcomingFilter, type UpcomingItem, type UpcomingType } from '../logic/upcoming'
import { todayISO } from '../logic/weeks'
import { DEADLINE_ICONS, deadlineColors } from '../logic/study'
import { areaColors } from '../logic/areas'
import type { EventCategory } from '../data/types'
import { WORKS_RANGES } from './ClassWorksCard'
import { subjectColorOf } from './useCalendarEvents'

const ICONS: Record<UpcomingType, string> = { ...DEADLINE_ICONS, project: '📁', deadline: '🚩' }
/** Shown before "see all". */
const FIRST = 8

export default function UpcomingCard({ goals, tactics }: { goals: Goal[]; tactics: Tactic[] }) {
  const { t, date } = useI18n()
  const u = t.home.upcoming
  const exams = useLive(() => repo.listExams(), [], [] as Exam[])
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  const projects = useLive(repo.listProjects, [], [] as Project[])
  const events = useLive(repo.listEvents, [], [] as CalendarEvent[])
  const stored = useLive(async () => (await repo.getSetting('upcomingFilter')) ?? null, [], null)
  const [all, setAll] = useState(false)
  // Each kind has its colour: exams red, quizzes orange, class works blue; projects and other deadlines the Deadlines colour.
  const kindColors = deadlineColors(useLive(() => repo.getSetting('deadlineColors'), [], null))
  const categories = useLive(repo.listCategories, [], [] as EventCategory[])
  const colorOf = (type: UpcomingType): string => (type === 'project' || type === 'deadline' ? areaColors(categories).deadline : kindColors[type])

  // The saved filter, ignoring a subject or goal that no longer exists.
  const saved = { ...DEFAULT_UPCOMING_FILTER, ...(stored ?? {}) }
  const filter: UpcomingFilter = {
    range: saved.range,
    types: savedTypes(stored),
    subjectId: subjects.some((s) => s.id === saved.subjectId) ? saved.subjectId : null,
    goalId: goals.some((g) => g.id === saved.goalId) ? saved.goalId : null,
  }
  const save = (patch: Partial<UpcomingFilter>) => repo.setSetting('upcomingFilter', { ...filter, ...patch, v: 1 })
  const toggleType = (type: UpcomingType) => {
    const on = filter.types.includes(type)
    if (on && filter.types.length === 1) return // keep at least one
    save({ types: on ? filter.types.filter((x) => x !== type) : [...filter.types, type] })
  }
  const filtered = filter.types.length < UPCOMING_TYPES.length || filter.subjectId !== null || filter.goalId !== null

  const today = todayISO()
  const tacticGoal = new Map(tactics.map((x) => [x.id, x.goal_id]))
  const items = filterUpcoming(upcomingItems({ exams, subjects, projects, events, tacticGoal }, today), filter)
  const shown = all ? items : items.slice(0, FIRST)
  const activeSubjects = subjects.filter((s) => !s.archived)
  const days = (n: number) => (n === 0 ? t.day.today : n === 1 ? t.day.tomorrow : t.day.inDays(n))

  const subjectOf = (x: UpcomingItem) => subjects.find((s) => s.id === x.subjectId)
  const label = (x: UpcomingItem) =>
    x.exam ? `${x.exam.title || t.students.kinds[x.exam.kind]}${x.deliverable ? ` — ${x.deliverable.title || '…'}` : ''}` : x.project ? x.project.name : x.event!.title
  const linkOf = (x: UpcomingItem) =>
    x.exam ? `/students/${x.exam.subject_id}` : x.project ? `/projects/${x.project.id}` : `/calendar?view=week&date=${x.date}`

  return (
    <div className="card stack upcoming-card">
      <h2>🔭 {u.title}</h2>
      <div className="upcoming-filters">
        <select aria-label={u.range} value={filter.range === null ? 'all' : String(filter.range)} onChange={(e) => save({ range: e.target.value === 'all' ? null : Number(e.target.value) })}>
          {WORKS_RANGES.map((r) => (
            <option key={String(r)} value={r === null ? 'all' : String(r)}>
              {t.students.works.ranges(r)}
            </option>
          ))}
        </select>
        <select aria-label={u.subject} value={filter.subjectId ?? ''} onChange={(e) => save({ subjectId: e.target.value || null })}>
          <option value="">{u.allSubjects}</option>
          {activeSubjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        {goals.length > 0 && (
          <select aria-label={u.goal} title={u.goalHint} value={filter.goalId ?? ''} onChange={(e) => save({ goalId: e.target.value || null })}>
            <option value="">{u.allGoals}</option>
            {goals.map((g) => (
              <option key={g.id} value={g.id}>
                🎯 {g.name}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="row upcoming-types" role="group" aria-label={u.what}>
        {UPCOMING_TYPES.map((type) => {
          const on = filter.types.includes(type)
          return (
            <button key={type} type="button" className={on ? 'chip on' : 'chip'} aria-pressed={on} onClick={() => toggleType(type)} style={on ? { borderColor: colorOf(type) } : undefined}>
              {ICONS[type]} {u.types[type]}
            </button>
          )
        })}
        {filtered && (
          <button type="button" className="link small-text" onClick={() => save({ types: [...UPCOMING_TYPES], subjectId: null, goalId: null })}>
            {u.reset}
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="muted">{u.empty}</p>
      ) : (
        <ul className="radar upcoming-list">
          {shown.map((x) => {
            const subject = subjectOf(x)
            return (
              <li key={x.key} className={x.daysLeft <= 3 ? 'urgent' : x.daysLeft <= 7 ? 'soon' : undefined} style={{ borderLeftColor: colorOf(x.type) }}>
                <span className="radar-days">{days(x.daysLeft)}</span>
                <span>
                  {ICONS[x.type]}{' '}
                  <span className="kind-tag" style={{ color: colorOf(x.type), borderColor: colorOf(x.type) }}>
                    {x.exam ? t.students.kinds[x.exam.kind] : u.kindTag[x.type as 'project' | 'deadline']}
                  </span>{' '}
                  <Link to={linkOf(x)}>{label(x)}</Link>
                  <span className="muted small-text">
                    {subject && (
                      <>
                        {' · '}
                        <span className="dot-color" style={{ background: subjectColorOf(subject, subjects.indexOf(subject)) }} /> {subject.name}
                      </>
                    )}
                    {' · '}
                    {date(x.date)}
                    {x.time ? ` ${x.time}` : ''}
                  </span>
                </span>
              </li>
            )
          })}
          {items.length > FIRST && (
            <li>
              <button type="button" className="link small-text" onClick={() => setAll(!all)}>
                {all ? u.showLess : u.showAll(items.length)}
              </button>
            </li>
          )}
        </ul>
      )}
    </div>
  )
}
