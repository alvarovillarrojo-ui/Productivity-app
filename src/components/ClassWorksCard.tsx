// "Upcoming class works": assignments, projects and group work of your
// subjects with a date still to come, nearest first, each with all its dates
// (e.g. presentation, then hand-in). You choose how far ahead it looks
// (1 week … 3 months, or all); the choice is remembered on this device.
// Used on Home and in Studies. Exams are shown apart.
import { Link } from 'react-router-dom'
import * as repo from '../data/repo'
import { useLive } from '../data/useLive'
import type { Exam, Subject } from '../data/types'
import { useI18n } from '../i18n'
import { upcomingClassWorks } from '../logic/study'
import { todayISO } from '../logic/weeks'
import { subjectColorOf } from './useCalendarEvents'

/** How far ahead, in days (null = all). */
export const WORKS_RANGES = [7, 14, 21, 30, 60, 90, null] as const
export const DEFAULT_WORKS_RANGE = 30

export default function ClassWorksCard({ max }: { max?: number }) {
  const { t, date } = useI18n()
  const w = t.students.works
  const exams = useLive(() => repo.listExams(), [], [] as Exam[])
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  const stored = useLive(async () => repo.getSetting('worksRange'), [], undefined as number | null | undefined)
  const range = stored === undefined ? DEFAULT_WORKS_RANGE : stored
  const today = todayISO()
  const all = upcomingClassWorks(exams, subjects, today, range)
  const shown = max ? all.slice(0, max) : all
  const days = (n: number) => (n === 0 ? t.day.today : n === 1 ? t.day.tomorrow : t.day.inDays(n))

  return (
    <div className="card stack">
      <div className="row spread">
        <h2>📝 {w.title}</h2>
        <select
          className="small-text"
          aria-label={w.rangeLabel}
          value={range === null ? 'all' : String(range)}
          onChange={(e) => repo.setSetting('worksRange', e.target.value === 'all' ? null : Number(e.target.value))}
        >
          {WORKS_RANGES.map((r) => (
            <option key={String(r)} value={r === null ? 'all' : String(r)}>
              {w.ranges(r)}
            </option>
          ))}
        </select>
      </div>
      {shown.length === 0 ? (
        <p className="muted">{w.empty}</p>
      ) : (
        <ul className="radar works">
          {shown.map(({ exam, subject, dates, daysLeft }) => (
            <li key={exam.id} className={daysLeft <= 3 ? 'urgent' : daysLeft <= 7 ? 'soon' : undefined}>
              <span className="radar-days">{days(daysLeft)}</span>
              <span>
                <span className="dot-color" style={{ background: subjectColorOf(subject, subjects.indexOf(subject)) }} />{' '}
                <Link to={`/students/${subject.id}`}>{subject.name}</Link> · <strong>{exam.title || t.students.kinds[exam.kind]}</strong>
                {exam.title && <span className="muted small-text"> ({t.students.kinds[exam.kind]})</span>}
                <span className="muted small-text works-dates">
                  {dates
                    .map((d) => `${d.deliverable ? d.deliverable.title || '…' : w.mainDate} · ${date(d.date)}${d.start_time ? ` ${d.start_time}` : ''}`)
                    .join('  ·  ')}
                </span>
              </span>
            </li>
          ))}
          {max && all.length > max && <li className="muted small-text">{t.calendar.more(all.length - max)}</li>}
        </ul>
      )}
    </div>
  )
}
