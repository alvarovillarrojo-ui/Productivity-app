// Day → Week: plan the week on Sunday, then adjust it day by day.
// At the weekend it opens on NEXT week (plan it); Monday–Friday on THIS week
// (adjust it); a switch at the top changes between them. Three steps:
//   1. REVIEW the week that ends: execution by goal, why tasks failed, study
//      hours, pomodoros, and a short reflection.
//   2. WHAT'S COMING: exams, deliverables, projects and deadlines, and next
//      week day by day (classes, blocks, deadlines).
//   3. SHARE OUT THE TASKS: move what was left open to next week, add tasks,
//      give them a day/time/priority (tap the title), and put them in blocks.
// "Week planned" removes the weekend reminder on Home.
import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import * as repo from '../data/repo'
import { useCycleTasks, useGoals, useTactics } from '../data/hooks'
import { useLive } from '../data/useLive'
import { MISS_CAUSES, type Cycle, type FocusSession, type StudyLog, type Subject, type Task } from '../data/types'
import { useI18n } from '../i18n'
import TaskRow from '../components/TaskRow'
import QuickAdd from '../components/QuickAdd'
import TextField from '../components/TextField'
import UpcomingCard from '../components/UpcomingCard'
import { BlocksToFill } from '../components/BlockTasks'
import { minimumOf, tacticLabel } from '../components/TacticSelect'
import { pctClass } from '../components/pctClass'
import { useCalendarEvents } from '../components/useCalendarEvents'
import { calendarItems } from '../logic/calendar'
import { formatMinutes } from '../logic/day'
import { executionPoints, formatHours, formatPct, missCauses, topCause, weekExecution } from '../logic/metrics'
import { studyHours, studyRangeFor } from '../logic/study'
import { byPriority, isBlock } from '../logic/taskActions'
import { defaultPlanTarget, leftOpen, planWeeks, reviewOf, weekFocus, type PlanTarget } from '../logic/weekPlan'
import { addDays, weekEnd, weekStart } from '../logic/weeks'

export default function WeekPlanner({ cycle, today }: { cycle: Cycle; today: string }) {
  const { t, date } = useI18n()
  const w = t.weekPlan
  const goals = useGoals(cycle.id)
  const tactics = useTactics(cycle.id)
  const tasks = useCycleTasks(cycle.id)
  const { events } = useCalendarEvents()
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  const studyTasks = useLive(repo.listStudyTasks, [], [] as Task[])
  const sessions = useLive(repo.listAllFocusSessions, [], [] as FocusSession[])
  const logs = useLive(() => repo.listStudyLogs(), [], [] as StudyLog[])

  const [target, setTarget] = useState<PlanTarget>(() => defaultPlanTarget(today))
  const { review: reviewOrNull, plan } = planWeeks(cycle, today, target)
  // Week 0 = nothing to review (no tasks in it).
  const review = reviewOrNull ?? 0
  const reviewTasks = reviewOrNull === null ? [] : tasks.filter((x) => x.week_number === review)
  const current = planWeeks(cycle, today, 'this').plan
  const next = planWeeks(cycle, today, 'next').plan
  const label = (id: string | null) => tacticLabel(id, goals, tactics, t.common.other)

  // 1. review
  const exec = weekExecution(cycle, review, reviewTasks, goals, tactics, today)
  const causes = missCauses(reviewTasks)
  const top = topCause(causes)
  const missedCount = reviewTasks.filter((x) => x.status === 'missed').length
  // Study hours of the week being reviewed (Monday–Sunday of that week).
  const reviewDay = reviewOrNull === null ? today : weekStart(cycle, review) > today ? weekStart(cycle, review) : weekEnd(cycle, review) < today ? weekEnd(cycle, review) : today
  const inWeek = studyRangeFor('week', reviewDay, cycle)
  const study = subjects.filter((x) => !x.archived).reduce((sum, x) => sum + studyHours(x.id, studyTasks, sessions, inWeek, logs), 0)
  const focus = weekFocus(sessions, cycle, review)
  const saved = reviewOf(cycle, review)

  // 3. next week
  const open = plan !== null && reviewOrNull !== null && plan !== review ? leftOpen(reviewTasks, tactics) : []
  const planTasks = plan === null ? [] : tasks.filter((x) => x.week_number === plan)
  const planTodos = byPriority(planTasks.filter((x) => !isBlock(x, tactics) && x.status === 'todo'))
  const planBlocks = planTasks.filter((x) => isBlock(x, tactics))
  const noDay = planTodos.filter((x) => !x.planned_date).length
  const planned = plan !== null && !!reviewOf(cycle, plan).planned_at

  const moveAll = () => plan !== null && repo.moveTasksToWeek(open.map((x) => x.id), plan)

  return (
    <div className="stack week-plan">
      {current !== next && next !== null && (
        <div className="row small-text week-target" role="group" aria-label={w.whichWeek}>
          <button className={target === 'this' ? 'chip on' : 'chip'} aria-pressed={target === 'this'} onClick={() => setTarget('this')}>
            {w.thisWeek(current ?? 1)}
          </button>
          <button className={target === 'next' ? 'chip on' : 'chip'} aria-pressed={target === 'next'} onClick={() => setTarget('next')}>
            {w.nextWeek(next)}
          </button>
        </div>
      )}
      <p className="muted small-text">{target === 'this' ? w.introThis : w.intro}</p>

      {/* ---------- 1. review ---------- */}
      {reviewOrNull !== null && (
      <details className="card stack week-review" open={target === 'next'}>
        <summary>
          <h2>{w.reviewTitle(review)}</h2>
        </summary>
        <p className="muted small-text">
          {date(weekStart(cycle, review))} – {date(weekEnd(cycle, review))}
        </p>
        <div className="study-kpis">
          <div className="card-inset kpi">
            <span className="muted small-text">{w.execution}</span>
            <span className={`kpi-value ${pctClass(exec.overall.pct)}`}>{formatPct(exec.overall.pct)}</span>
            <span className="muted small-text">{w.points(executionPoints(exec.overall), exec.overall.counted)}</span>
          </div>
          <div className="card-inset kpi">
            <span className="muted small-text">{w.study}</span>
            <span className="kpi-value">{formatHours(study)}</span>
          </div>
          <div className="card-inset kpi">
            <span className="muted small-text">{w.focus}</span>
            <span className="kpi-value">{focus.pomodoros}</span>
            <span className="muted small-text">{formatMinutes(focus.minutes)}</span>
          </div>
        </div>
        {goals.length > 0 && (
          <ul className="week-goals">
            {goals.map((g) => {
              const e = exec.byGoal.get(g.id)
              return (
                <li key={g.id}>
                  <span className="grow">{g.name}</span>
                  <span className={pctClass(e?.pct ?? null)}>{formatPct(e?.pct ?? null)}</span>
                  <span className="muted small-text">
                    {' '}
                    · {w.points(e ? executionPoints(e) : 0, e?.counted ?? 0)}
                  </span>
                </li>
              )
            })}
          </ul>
        )}
        <div>
          <h3>{t.causes.title}</h3>
          {missedCount === 0 ? (
            <p className="muted small-text">{w.noMissed}</p>
          ) : (
            <>
              <div className="row small-text" style={{ flexWrap: 'wrap' }}>
                {MISS_CAUSES.filter((c) => causes[c] > 0).map((c) => (
                  <span key={c} className="chip">
                    {t.causes.names[c]} · {causes[c]}
                  </span>
                ))}
                {causes.none > 0 && (
                  <span className="chip">
                    {t.causes.noCause} · {causes.none}
                  </span>
                )}
              </div>
              {top && <p className="small-text">{w.causeTip[top]}</p>}
            </>
          )}
        </div>
        <label className="field">
          <span>{w.reflection}</span>
          <TextField multiline rows={3} className="textarea" placeholder={w.reflectionPlaceholder} value={saved.note} onSave={(note) => repo.saveWeekReview(cycle.id, review, { note })} />
        </label>
      </details>
      )}

      {/* ---------- 2. what's coming ---------- */}
      <h2 className="week-step">{w.comingTitle}</h2>
      <UpcomingCard goals={goals} tactics={tactics} />
      {plan !== null && <NextWeekDays cycle={cycle} week={plan} events={events} tasks={tasks} />}

      {/* ---------- 3. tasks ---------- */}
      <h2 className="week-step">{plan === null ? w.cycleEnds : w.tasksTitle(plan)}</h2>
      {plan === null ? (
        <p className="note">
          {w.cycleEndsHint} <Link to="/setup">{t.common.startNewCycle}</Link>
        </p>
      ) : (
        <>
          {open.length > 0 && (
            <div className="card stack">
              <div className="row spread">
                <h3>{w.leftOpen(review, open.length)}</h3>
                <button className="btn" onClick={moveAll}>
                  {w.moveAll(plan)}
                </button>
              </div>
              <p className="muted small-text">{w.leftOpenHint}</p>
              <ul className="task-list">
                {open.map((x) => (
                  <Fragment key={x.id}>
                    <TaskRow task={x} context={label(x.tactic_id)} minimum={minimumOf(x.tactic_id, tactics)} />
                    <li className="week-move">
                      <button className="link small-text" onClick={() => repo.moveTasksToWeek([x.id], plan)}>
                        {w.moveOne(plan)}
                      </button>
                    </li>
                  </Fragment>
                ))}
              </ul>
            </div>
          )}

          <div className="card stack">
            <h3>{w.nextTasks(plan, planTodos.length)}</h3>
            <QuickAdd cycle={cycle} week={plan} goals={goals} tactics={tactics} minDate={weekStart(cycle, plan)} maxDate={weekEnd(cycle, plan)} />
            {planTodos.length === 0 ? (
              <p className="muted small-text">{w.noNextTasks}</p>
            ) : (
              <>
                <p className="muted small-text">{noDay > 0 ? w.noDayHint(noDay) : w.allPlaced}</p>
                <ul className="task-list">
                  {planTodos.map((x) => (
                    <TaskRow key={x.id} task={x} context={label(x.tactic_id)} minimum={minimumOf(x.tactic_id, tactics)} />
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="card stack">
            <h3>{w.blocksTitle(plan)}</h3>
            <p className="muted small-text">{t.day.fillHint}</p>
            {planBlocks.length === 0 ? <p className="muted small-text">{w.noBlocks}</p> : <BlocksToFill blocks={planBlocks} tasks={tasks} tactics={tactics} showDay />}
          </div>

          <div className="card row spread week-done">
            <span className={planned ? 'good' : 'muted'}>{planned ? w.plannedYes : w.plannedNo}</span>
            <button
              className={planned ? 'btn' : 'btn primary'}
              onClick={() => repo.saveWeekReview(cycle.id, plan, { planned_at: planned ? null : new Date().toISOString() })}
            >
              {planned ? w.undoPlanned : w.markPlanned}
            </button>
          </div>
        </>
      )}
    </div>
  )
}

/** Next week day by day: classes, blocks and other events, deadlines. */
function NextWeekDays({ cycle, week, events, tasks }: { cycle: Cycle; week: number; events: Parameters<typeof calendarItems>[0]; tasks: Task[] }) {
  const { t, date } = useI18n()
  const w = t.weekPlan
  const from = weekStart(cycle, week)
  const items = calendarItems(events, tasks, from, weekEnd(cycle, week))
  const days = Array.from({ length: 7 }, (_, i) => addDays(from, i))
  return (
    <div className="card stack">
      <div className="row spread">
        <h3>{w.daysTitle(week)}</h3>
        <Link to={`/calendar?date=${from}`} className="small-text">
          {w.openCalendar}
        </Link>
      </div>
      <ul className="week-days">
        {days.map((d) => {
          const mine = items.filter((x) => x.date === d)
          const classes = mine.filter((x) => x.event?.kind === 'class').length
          const blocks = mine.filter((x) => x.task && x.task.kind === 'block').length
          const taskCount = mine.filter((x) => x.task && x.task.kind !== 'block').length
          const deadlines = mine.filter((x) => x.event && x.event.kind === 'deadline')
          const others = mine.filter((x) => x.event && x.event.kind !== 'class' && x.event.kind !== 'deadline')
          const parts = [
            classes > 0 && w.classes(classes),
            blocks > 0 && w.blocks(blocks),
            taskCount > 0 && w.tasks(taskCount),
            others.length > 0 && w.events(others.length),
          ].filter(Boolean)
          return (
            <li key={d}>
              <strong className="week-day-name">{date(d)}</strong>
              <span className={parts.length || deadlines.length ? '' : 'muted'}>
                {parts.length === 0 && deadlines.length === 0 ? w.free : parts.join(' · ')}
                {deadlines.map((x) => (
                  <Fragment key={x.key}>
                    {parts.length > 0 || deadlines.indexOf(x) > 0 ? ' · ' : ''}
                    <span className="bad">⏰ {x.event!.title}</span>
                  </Fragment>
                ))}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
