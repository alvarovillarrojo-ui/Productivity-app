// Day → Week: plan the week on Sunday, then adjust it day by day.
// At the weekend it opens on NEXT week (plan it); Monday–Friday on THIS week
// (adjust it); a switch at the top changes between them.
//   - WHAT'S COMING: exams, deliverables, projects and deadlines (with filters).
//   - YOUR WEEK: the calendar, 7 days side by side, with each day's free time.
//   - STEP 1: place the cycle's blocks (day + time; a free time is suggested).
//   - STEP 2: put concrete tasks inside those blocks.
//   - STEP 3: day-to-day tasks: bring what was left open, add new ones, give
//     each a day.
//   - "Week planned" removes the weekend reminder on Home.
//   - The REVIEW of the previous week is at the end, folded.
import { Fragment, useState } from 'react'
import SubjectWeekHours from '../components/SubjectWeekHours'
import { Link } from 'react-router-dom'
import * as repo from '../data/repo'
import { useCycleTasks, useGoals, useTactics } from '../data/hooks'
import { useLive } from '../data/useLive'
import { MISS_CAUSES, type Cycle, type FocusSession, type Goal, type StudyLog, type Subject, type Tactic, type Task } from '../data/types'
import { useI18n } from '../i18n'
import TaskRow from '../components/TaskRow'
import TaskWindow from '../components/TaskWindow'
import QuickAdd from '../components/QuickAdd'
import TextField from '../components/TextField'
import { MinutesField } from '../components/NumberField'
import UpcomingCard from '../components/UpcomingCard'
import WeekView from '../components/WeekView'
import { useCalendarEditor } from './CalendarScreen'
import { blockBadge } from '../components/BlockTasks'
import { TimeInput } from '../components/DateTimeInput'
import { BlocksToFill } from '../components/BlockTasks'
import { minimumOf, tacticLabel } from '../components/TacticSelect'
import { eventColorOf, goalColorOf } from '../components/colors'
import { useTaskColors } from '../components/AreaColorFields'
import { pctClass } from '../components/pctClass'
import { useCalendarEvents } from '../components/useCalendarEvents'
import { calendarItems, isValidTime, toMinutes, type CalendarItem } from '../logic/calendar'
import { formatMinutes, type Slot } from '../logic/day'
import { executionPoints, formatHours, formatPct, missCauses, topCause, weekExecution } from '../logic/metrics'
import { studyHours, studyRangeFor } from '../logic/study'
import { blockNumber, byPriority, isBlock, tasksInBlock } from '../logic/taskActions'
import {
  busyOfDay,
  defaultPlanTarget,
  freeByDay,
  leftOpen,
  looseTasks,
  placedBlocks,
  planWeeks,
  reviewOf,
  suggestTime,
  unplacedBlocks,
  weekFocus,
  type PlanTarget,
} from '../logic/weekPlan'
import { formatWeekday, weekDates, weekEnd, weekStart } from '../logic/weeks'

const DEFAULT_BLOCK_HOURS = 1

export default function WeekPlanner({ cycle, today }: { cycle: Cycle; today: string }) {
  const { t } = useI18n()
  const w = t.weekPlan
  const goals = useGoals(cycle.id)
  const tactics = useTactics(cycle.id)
  const tasks = useCycleTasks(cycle.id)
  const { events, categories, subjectOfEvent } = useCalendarEvents()
  const dayWindow = useLive(repo.getDayWindow, [], repo.DEFAULT_DAY_WINDOW)
  const window: Slot = { start: toMinutes(dayWindow.start), end: toMinutes(dayWindow.end) }
  const [openTaskId, setOpenTaskId] = useState<string | null>(null)
  const openTask = openTaskId ? (tasks.find((x) => x.id === openTaskId) ?? null) : null

  const [target, setTarget] = useState<PlanTarget>(() => defaultPlanTarget(today))
  const { review, plan } = planWeeks(cycle, today, target)
  const current = planWeeks(cycle, today, 'this').plan
  const next = planWeeks(cycle, today, 'next').plan
  const label = (id: string | null) => tacticLabel(id, goals, tactics, t.common.other)

  const planTasks = plan === null ? [] : tasks.filter((x) => x.week_number === plan)
  const toPlace = unplacedBlocks(planTasks, tactics)
  const placed = placedBlocks(planTasks, tactics)
  const loose = byPriority(looseTasks(planTasks, tactics))
  const open = plan !== null && review !== null && plan !== review ? leftOpen(tasks.filter((x) => x.week_number === review), tactics) : []
  const days = plan === null ? [] : weekDates(weekStart(cycle, plan))
  const free = freeByDay(events, tasks, days, window)
  const totalFree = [...free.values()].reduce((s, m) => s + m, 0)
  const planned = plan !== null && !!reviewOf(cycle, plan).planned_at

  // The week calendar: tasks inside a block are shown by their block, not on their own.
  const ids = new Set(tasks.map((x) => x.id))
  const shownTasks = tasks.filter((x) => !(x.block_id && ids.has(x.block_id)))
  const taskColors = useTaskColors(goals, tactics)
  const colorOf = (i: CalendarItem) => (i.kind === 'event' ? eventColorOf(i.event!) : taskColors.colorOf(i.task!))
  // The same windows as the Calendar screen (create, edit, move, duplicate,
  // delete), except that a block opens "what will you do in it".
  const editor = useCalendarEditor({ cycle, goals, tactics, tasks, categories, subjectOfEvent })
  const openItem = (i: CalendarItem) => {
    if (i.task && isBlock(i.task, tactics)) return setOpenTaskId(i.task.id)
    editor.openItem(i)
  }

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

      {/* ---------- what's coming ---------- */}
      <h2 className="week-step">{w.comingTitle}</h2>
      <UpcomingCard goals={goals} tactics={tactics} />

      {plan === null ? (
        <p className="note">
          {w.cycleEnds}. {w.cycleEndsHint} <Link to="/setup">{t.common.startNewCycle}</Link>
        </p>
      ) : (
        <>
          {/* ---------- the week, day by day ---------- */}
          <h2 className="week-step">{w.weekTitle(plan)}</h2>
          <p className="muted small-text">{w.weekFree(formatMinutes(totalFree), dayWindow.start, dayWindow.end)}</p>
          <WeekView
            days={days}
            today={today}
            items={calendarItems(events, shownTasks, days[0], days[6])}
            colorOf={colorOf}
            badgeOf={(i) => (i.task ? blockBadge(i.task.id, tasks) : '')}
            insideOf={(i) => (i.task ? tasksInBlock(i.task.id, tasks) : [])}
            onItem={openItem}
            onSlot={editor.openSlot}
            onMove={editor.moveItem}
            freeOf={(d) => w.dayFree(formatMinutes(free.get(d) ?? 0))}
          />
          <SubjectWeekHours cycle={cycle} week={plan} />

          {/* ---------- step 1: place the blocks ---------- */}
          <div className="card stack">
            <h2>{w.step1Title}</h2>
            <p className="muted small-text">{w.step1Hint}</p>
            {toPlace.length === 0 ? (
              <p className="good small-text">{placed.length > 0 ? w.allBlocksPlaced : w.noBlocks}</p>
            ) : (
              <ul className="place-blocks">
                {toPlace.map((b) => (
                  <PlaceBlock key={b.id} block={b} days={days} events={events} tasks={tasks} window={window} goals={goals} tactics={tactics} />
                ))}
              </ul>
            )}
          </div>

          {/* ---------- step 2: tasks inside the blocks ---------- */}
          <div className="card stack">
            <h2>{w.step2Title}</h2>
            <p className="muted small-text">{w.step2Hint}</p>
            {placed.length === 0 ? <p className="muted small-text">{w.step2Empty}</p> : <BlocksToFill blocks={placed} tasks={tasks} tactics={tactics} showDay />}
          </div>

          {/* ---------- step 3: day-to-day tasks ---------- */}
          <div className="card stack">
            <h2>{w.step3Title}</h2>
            <p className="muted small-text">{w.step3Hint}</p>
            {open.length > 0 && review !== null && (
              <div className="card-inset stack">
                <div className="row spread">
                  <h3>{w.leftOpen(review, open.length)}</h3>
                  <button className="btn" onClick={() => repo.passTasksToWeek(open.map((x) => x.id), plan)}>
                    {w.moveAll(plan)}
                  </button>
                </div>
                <p className="muted small-text">{w.leftOpenHint}</p>
                <ul className="task-list">
                  {open.map((x) => (
                    <Fragment key={x.id}>
                      <TaskRow task={x} context={label(x.tactic_id)} minimum={minimumOf(x.tactic_id, tactics)} />
                      <li className="week-move">
                        <button className="link small-text" onClick={() => repo.passTasksToWeek([x.id], plan)}>
                          {w.moveOne(plan)}
                        </button>
                      </li>
                    </Fragment>
                  ))}
                </ul>
              </div>
            )}
            <QuickAdd cycle={cycle} week={plan} goals={goals} tactics={tactics} minDate={weekStart(cycle, plan)} maxDate={weekEnd(cycle, plan)} />
            {loose.length === 0 ? (
              <p className="muted small-text">{w.noNextTasks}</p>
            ) : (
              <ul className="task-list">
                {loose.map((x) => (
                  <Fragment key={x.id}>
                    <TaskRow task={x} context={label(x.tactic_id)} minimum={minimumOf(x.tactic_id, tactics)} />
                    <li className="week-move">
                      <DayChips value={x.planned_date} days={days} onPick={(d) => repo.updateTask(x.id, d ? { planned_date: d } : { planned_date: null, start_time: null })} />
                      {x.planned_date && <TimeInput aria-label={t.tasks.timeOptional} title={t.tasks.timeOptional} value={x.start_time ?? ''} onChange={(v) => repo.updateTask(x.id, { start_time: v || null })} />}
                    </li>
                  </Fragment>
                ))}
              </ul>
            )}
          </div>

          <div className="card row spread week-done">
            <span className={planned ? 'good' : 'muted'}>{planned ? w.plannedYes : w.plannedNo}</span>
            <button className={planned ? 'btn' : 'btn primary'} onClick={() => repo.saveWeekReview(cycle.id, plan, { planned_at: planned ? null : new Date().toISOString() })}>
              {planned ? w.undoPlanned : w.markPlanned}
            </button>
          </div>
        </>
      )}

      {review !== null && <WeekReviewCard cycle={cycle} week={review} today={today} tasks={tasks} goals={goals} tactics={tactics} />}

      {editor.element}
      {openTask && <TaskWindow task={openTask} tasks={tasks} tactics={tactics} onClose={() => setOpenTaskId(null)} />}
    </div>
  )
}

/** "L M X J V S D" (+ "No day"): the day of a task, in one tap. */
function DayChips({ value, days, onPick, noDay = true }: { value: string | null; days: string[]; onPick: (day: string | null) => void; noDay?: boolean }) {
  const { t, locale } = useI18n()
  return (
    <div className="row day-chips" role="group" aria-label={t.weekPlan.pickDay}>
      {days.map((d) => (
        <button key={d} className={value === d ? 'chip on' : 'chip'} aria-pressed={value === d} title={d} onClick={() => onPick(d)}>
          {formatWeekday(d, locale, 'short')}
        </button>
      ))}
      {noDay && (
        <button className={value === null ? 'chip on' : 'chip'} aria-pressed={value === null} onClick={() => onPick(null)}>
          {t.weekPlan.noDay}
        </button>
      )}
    </div>
  )
}

/** Step 1: one block to place: pick a day, a free time is suggested, then "Place". */
function PlaceBlock({
  block,
  days,
  events,
  tasks,
  window,
  goals,
  tactics,
}: {
  block: Task
  days: string[]
  events: Parameters<typeof busyOfDay>[0]
  tasks: Task[]
  window: Slot
  goals: Goal[]
  tactics: Tactic[]
}) {
  const { t } = useI18n()
  const w = t.weekPlan
  const [day, setDay] = useState<string | null>(block.planned_date)
  const [hours, setHours] = useState<number | null>(block.planned_hours ?? DEFAULT_BLOCK_HOURS)
  const minutes = Math.round((hours ?? DEFAULT_BLOCK_HOURS) * 60)
  const suggest = (d: string) => suggestTime(busyOfDay(events, tasks, d), window, minutes)
  const [time, setTime] = useState(block.start_time ?? (block.planned_date ? suggest(block.planned_date) : ''))
  const goalIndex = goals.findIndex((g) => g.id === tactics.find((x) => x.id === block.tactic_id)?.goal_id)
  const color = goalIndex >= 0 ? goalColorOf(goals[goalIndex], goalIndex) : 'var(--muted)'

  const pick = (d: string | null) => {
    if (!d) return
    setDay(d)
    setTime(suggest(d))
  }
  const place = () => {
    if (!day || !isValidTime(time)) return
    void repo.updateTask(block.id, { planned_date: day, start_time: time, planned_hours: hours ?? DEFAULT_BLOCK_HOURS })
  }

  return (
    <li className="card-inset stack place-block" style={{ borderLeftColor: color }}>
      <div className="row spread">
        <strong>{block.title}</strong>
        {(() => {
          const k = blockNumber(block, tasks, tactics)
          return k ? <span className="muted small-text"> {t.blocks.numberOf(k.n, k.of)}</span> : null
        })()}
        <span className="muted small-text">{tacticLabel(block.tactic_id, goals, tactics, t.common.other)}</span>
      </div>
      <DayChips value={day} days={days} onPick={pick} noDay={false} />
      {day && (
        <div className="row place-block-time">
          <label className="field">
            <span>{t.calendar.start}</span>
            <TimeInput value={time} onChange={setTime} />
          </label>
          <label className="field">
            <span>{t.calendar.duration}</span>
            <MinutesField hours={hours} placeholder="60" onChange={setHours} />
          </label>
          <button className="btn primary" disabled={!isValidTime(time)} onClick={place}>
            {w.place}
          </button>
        </div>
      )}
    </li>
  )
}

/** The previous week's review, folded at the end. */
function WeekReviewCard({ cycle, week, today, tasks, goals, tactics }: { cycle: Cycle; week: number; today: string; tasks: Task[]; goals: Goal[]; tactics: Tactic[] }) {
  const { t, date } = useI18n()
  const w = t.weekPlan
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  const studyTasks = useLive(repo.listStudyTasks, [], [] as Task[])
  const sessions = useLive(repo.listAllFocusSessions, [], [] as FocusSession[])
  const logs = useLive(() => repo.listStudyLogs(), [], [] as StudyLog[])

  const weekTasks = tasks.filter((x) => x.week_number === week)
  const exec = weekExecution(cycle, week, weekTasks, goals, tactics, today)
  const causes = missCauses(weekTasks)
  const top = topCause(causes)
  const missedCount = weekTasks.filter((x) => x.status === 'missed').length
  // Study hours of that week (Monday–Sunday).
  const from = weekStart(cycle, week)
  const to = weekEnd(cycle, week)
  const inWeek = studyRangeFor('week', from > today ? from : to < today ? to : today, cycle)
  const study = subjects.filter((x) => !x.archived).reduce((sum, x) => sum + studyHours(x.id, studyTasks, sessions, inWeek, logs), 0)
  const focus = weekFocus(sessions, cycle, week)
  const saved = reviewOf(cycle, week)

  return (
    <details className="card stack week-review">
      <summary>
        <h2>{w.reviewTitle(week)}</h2>
      </summary>
      <p className="muted small-text">
        {date(from)} – {date(to)}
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
                <span className="muted small-text"> · {w.points(e ? executionPoints(e) : 0, e?.counted ?? 0)}</span>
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
        <TextField multiline rows={3} className="textarea" placeholder={w.reflectionPlaceholder} value={saved.note} onSave={(note) => repo.saveWeekReview(cycle.id, week, { note })} />
      </label>
    </details>
  )
}
