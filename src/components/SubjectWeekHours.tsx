// "Horas por asignatura": for one week of the cycle, the hours planned for each
// subject (its blocks and tasks, a block shared between its subjects), the hours
// really done (tasks, pomodoros, hours by hand) and its weekly target.
// Shown in Studies (with ‹ › to change week) and in the weekly planner.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Cycle, FocusSession, StudyLog, Subject, Task } from '../data/types'
import * as repo from '../data/repo'
import { useCycleTasks } from '../data/hooks'
import { useLive } from '../data/useLive'
import { useI18n } from '../i18n'
import { formatHours } from '../logic/metrics'
import { plannedSubjectHours, studyHours, weekRange } from '../logic/study'
import { subjectColorOf } from './useCalendarEvents'

export default function SubjectWeekHours({ cycle, week: startWeek, canChangeWeek }: { cycle: Cycle; week: number; canChangeWeek?: boolean }) {
  const { t } = useI18n()
  const h = t.students.weekHours
  const [chosen, setChosen] = useState<number | null>(null)
  const week = canChangeWeek && chosen !== null ? chosen : startWeek
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  const cycleTasks = useCycleTasks(cycle.id)
  const studyTasks = useLive(repo.listStudyTasks, [], [] as Task[])
  const sessions = useLive(repo.listAllFocusSessions, [], [] as FocusSession[])
  const logs = useLive(() => repo.listStudyLogs(), [], [] as StudyLog[])

  const planned = plannedSubjectHours(cycleTasks.filter((x) => x.week_number === week))
  const range = weekRange(cycle, week)
  const rows = subjects
    .map((s, index) => ({
      s,
      color: subjectColorOf(s, index),
      plan: planned[s.id] ?? 0,
      done: studyHours(s.id, studyTasks, sessions, range, logs),
      target: s.weekly_hours_target ?? null,
    }))
    .filter((r) => !r.s.archived || r.plan > 0 || r.done > 0)
    .filter((r) => r.plan > 0 || r.done > 0 || (r.target ?? 0) > 0)
  const total = (k: 'plan' | 'done') => rows.reduce((sum, r) => sum + r[k], 0)

  return (
    <div className="card stack subject-week-hours">
      <div className="row spread">
        <h2>{h.title}</h2>
        {canChangeWeek && (
          <div className="row">
            <button className="btn small" aria-label={t.common.back} disabled={week <= 1} onClick={() => setChosen(week - 1)}>
              ‹
            </button>
            <span className="small-text">{h.week(week)}</span>
            <button className="btn small" aria-label={t.common.next} disabled={week >= cycle.length_weeks} onClick={() => setChosen(week + 1)}>
              ›
            </button>
          </div>
        )}
      </div>
      <p className="muted small-text">{h.hint}</p>
      {rows.length === 0 ? (
        <p className="muted small-text">{h.empty}</p>
      ) : (
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>{h.subject}</th>
                <th className="num">{h.planned}</th>
                <th className="num">{h.done}</th>
                <th className="num">{h.target}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.s.id}>
                  <td>
                    <span className="dot-color" style={{ background: r.color }} />{' '}
                    <Link to={`/students/${r.s.id}`}>{r.s.name}</Link>
                  </td>
                  <td className="num">{r.plan > 0 ? formatHours(r.plan) : '–'}</td>
                  <td className={`num${r.target !== null && r.done >= r.target ? ' good' : ''}`}>{r.done > 0 ? formatHours(r.done) : '–'}</td>
                  <td className="num muted">{r.target !== null ? formatHours(r.target) : '–'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>{h.total}</th>
                <th className="num">{formatHours(total('plan'))}</th>
                <th className="num">{formatHours(total('done'))}</th>
                <th />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}
