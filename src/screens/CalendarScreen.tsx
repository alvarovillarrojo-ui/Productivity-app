// Calendar: week view (hours, Monday → Sunday) and month view.
//
// Shows two kinds of things:
//   - EVENTS: classes, exams, meetings… (optionally repeating every week)
//   - TASKS of the current cycle that have a date (and a time, to appear as a
//     block). Blocks are coloured by goal; done tasks are faded with a ✓.
// Click an empty slot to add an event or place a task there; click a block to
// change it. The address remembers the view: #/calendar?view=month&date=…
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useCalendarEvents } from '../components/useCalendarEvents'
import * as repo from '../data/repo'
import { useActiveCycle, useCycleTasks, useGoals, useTactics } from '../data/hooks'
import { TASK_PRIORITIES, type CalendarEvent, type Cycle, type EventCategory, type Goal, type ISODate, type Tactic, type Task, type TaskPriority } from '../data/types'
import { useI18n } from '../i18n'
import Modal from '../components/Modal'
import NumberField from '../components/NumberField'
import TacticSelect, { minimumOf, tacticLabel } from '../components/TacticSelect'
import TaskDetail, { PriorityDot } from '../components/TaskDetail'
import StatusButtons, { StatusBadge } from '../components/StatusButtons'
import { attachableTasks, byPriority, isBlock, tasksInBlock, type InsideItem } from '../logic/taskActions'
import SubjectSelect, { SubjectTag } from '../components/SubjectSelect'
import StudyTargetSelect from '../components/StudyTargetSelect'
import CausePicker from '../components/CausePicker'
import { EVENT_COLOR, eventColorOf, goalColorOf } from '../components/colors'
import { areaColors, groupOfItem, isPickableArea, type CalendarGroup } from '../logic/areas'
import { useLive } from '../data/useLive'
import { DEFAULT_CALENDAR_HOURS } from '../logic/calendar'
import { projectIdOfEvent } from '../logic/projects'
import ColorPicker from '../components/ColorPicker'
import BlockTasks, { blockBadge } from '../components/BlockTasks'
import CalendarItemButton from '../components/CalendarItemButton'
import AreasEditor from '../components/AreasEditor'
import {
  addMonths,
  calendarItems,
  DEFAULT_BLOCK_MINUTES,
  fromMinutes,
  isValidTime,
  layoutDay,
  monthGrid,
  toMinutes,
  type CalendarItem,
} from '../logic/calendar'
import { addDays, formatWeekday, isValidDate, todayISO, weekDates, weekNumberOf, weekStart } from '../logic/weeks'
import { DateInput, TimeInput } from '../components/DateTimeInput'

/** Height of one hour in the week view, in pixels. */
const HOUR_PX = 48
const OTHER_COLOR = '#94a3b8'

type Dialog =
  | {
      kind: 'event'
      event: CalendarEvent | null
      date: ISODate
      time: string | null
      /** Filled in for a copy ("Duplicar"). */
      initial?: repo.NewEvent
      /** Opened from an empty slot: can be switched to a task of the cycle. */
      isNew?: boolean
      title?: string
    }
  | { kind: 'newTask'; date: ISODate; time: string; title?: string }
  | { kind: 'task'; task: Task; date: ISODate; time: string }
  | { kind: 'categories' }

export default function CalendarScreen() {
  const { t, locale, date: fmtDate } = useI18n()
  const c = t.calendar
  const today = todayISO()
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'month' ? 'month' : 'week'
  const raw = params.get('date') ?? ''
  const date = isValidDate(raw) ? raw : today
  const go = (v: 'week' | 'month', d: ISODate) => setParams({ view: v, date: d }, { replace: true })

  const cycle = useActiveCycle() ?? null
  const goals = useGoals(cycle?.id)
  const tactics = useTactics(cycle?.id)
  const tasks = useCycleTasks(cycle?.id)
  const { events, categories, subjectOfEvent } = useCalendarEvents()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<Dialog | null>(null)

  const goalColorById = new Map(goals.map((g, i) => [g.id, goalColorOf(g, i)]))
  const tacticGoal = new Map(tactics.map((x) => [x.id, x.goal_id]))
  const colorOf = (item: CalendarItem): string => {
    if (item.kind === 'event') return eventColorOf(item.event!)
    const goalId = item.task?.tactic_id ? tacticGoal.get(item.task.tactic_id) : undefined
    return (goalId !== undefined && goalColorById.get(goalId)) || OTHER_COLOR
  }
  // Groups you hid (one per goal, Uni, Exams, Rest), remembered on this device.
  const hiddenList = useLive(async () => (await repo.getSetting('calendarHidden')) ?? [], [], [] as string[])
  const hidden = new Set(hiddenList)
  const toggleGroup = (g: CalendarGroup) => repo.toggleCalendarGroup(g)
  const groupOf = (item: CalendarItem) => groupOfItem(item, tacticGoal, categories)
  const visible = (items: CalendarItem[]) => (hidden.size ? items.filter((i) => !hidden.has(groupOf(i))) : items)
  const openItem = (item: CalendarItem) => {
    // An exam opens its subject (exams are edited in Studies); a project's deadline opens the project.
    const projectId = item.kind === 'event' ? projectIdOfEvent(item.event!.id) : null
    if (projectId) return navigate(`/projects/${projectId}`)
    const subjectId = item.kind === 'event' ? subjectOfEvent(item.event!.id) : null
    if (subjectId) return navigate(`/students/${subjectId}`)
    return item.kind === 'event'
      ? setDialog({
          kind: 'event',
          event: item.event!,
          date: item.date,
          time: item.event!.start_time,
        })
      : setDialog({
          kind: 'task',
          task: item.task!,
          date: item.date,
          time: item.task!.start_time ?? '09:00',
        })
  }

  const days = weekDates(date)
  const grid = monthGrid(date)
  const rawLabel =
    view === 'week'
      ? `${fmtDate(days[0])} – ${fmtDate(days[6])}`
      : new Date(`${date.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' })
  // Capital first letter only ("noviembre de 2026" → "Noviembre de 2026").
  const label = rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1)
  const step = (n: number) => go(view, view === 'week' ? addDays(date, 7 * n) : addMonths(date, n))

  // Tasks of the cycle week shown, that aren't in the calendar at a time yet.
  const cycleWeek = cycle ? weekNumberOf(cycle, days[0]) : 0
  const inCycle = cycle !== null && cycleWeek >= 1 && cycleWeek <= cycle.length_weeks
  // Tasks inside a block are shown by the block (☑ 1/2), not on their own.
  const ids = new Set(tasks.map((x) => x.id))
  const shown = tasks.filter((x) => !(x.block_id && ids.has(x.block_id)))
  const unplaced = inCycle ? shown.filter((x) => x.week_number === cycleWeek && !(x.planned_date && x.start_time)) : []

  return (
    <section className="stack calendar">
      <div className="row spread">
        <h1>{c.title}</h1>
        <div className="row">
          <div className="tabs compact" role="tablist">
            <button role="tab" aria-selected={view === 'week'} className={view === 'week' ? 'tab on' : 'tab'} onClick={() => go('week', date)}>
              {c.week}
            </button>
            <button role="tab" aria-selected={view === 'month'} className={view === 'month' ? 'tab on' : 'tab'} onClick={() => go('month', date)}>
              {c.month}
            </button>
          </div>
        </div>
      </div>
      <div className="row">
        <button className="btn" aria-label={c.prev} onClick={() => step(-1)}>
          ‹
        </button>
        <button className="btn" onClick={() => go(view, today)}>
          {c.today}
        </button>
        <button className="btn" aria-label={c.next} onClick={() => step(1)}>
          ›
        </button>
        <strong className="cal-label">{label}</strong>
      </div>
      <GroupSwitches
        groups={[
          ...goals.map((g, i) => ({ key: `goal:${g.id}` as CalendarGroup, name: g.name, color: goalColorOf(g, i) })),
          { key: 'uni', name: c.groupUni, color: areaColors(categories).uni },
          { key: 'exams', name: c.groupExams, color: areaColors(categories).exam },
          { key: 'rest', name: c.groupRest, color: OTHER_COLOR },
        ]}
        hidden={hidden}
        onToggle={toggleGroup}
        onShowAll={() => repo.setSetting('calendarHidden', [])}
      />

      {view === 'week' ? (
        <>
          {!inCycle && cycle && <p className="muted small-text">{c.outsideCycle}</p>}
          <WeekView
            days={days}
            today={today}
            items={visible(calendarItems(events, shown, days[0], days[6]))}
            colorOf={colorOf}
            badgeOf={(i) => (i.task ? blockBadge(i.task.id, tasks) : '')}
            insideOf={(i) => (i.task ? tasksInBlock(i.task.id, tasks) : [])}
            onItem={openItem}
            onSlot={(d, time) => setDialog({ kind: 'event', event: null, date: d, time, isNew: true })}
          />
          <p className="muted small-text">
            {c.clickSlot} <Link to="/data?action=ics">{c.importIcs}</Link>
          </p>
          <Legend goals={goals} categories={categories} events={events} onEdit={() => setDialog({ kind: 'categories' })} />
          {inCycle && (
            <div className="card">
              <h2>{c.unscheduled(unplaced.length)}</h2>
              {unplaced.length === 0 ? (
                <p className="muted">{c.allPlaced}</p>
              ) : (
                <>
                  <p className="muted small-text">{c.unscheduledHint}</p>
                  <div className="row">
                    {unplaced.map((task) => (
                      <button
                        key={task.id}
                        className="chip"
                        style={{
                          borderLeft: `4px solid ${colorOf({ kind: 'task', task } as CalendarItem)}`,
                        }}
                        onClick={() =>
                          setDialog({
                            kind: 'task',
                            task,
                            date: task.planned_date ?? (days.includes(today) ? today : days[0]),
                            time: '09:00',
                          })
                        }
                      >
                        {task.status === 'done' ? '✓ ' : ''}
                        {task.title}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </>
      ) : (
        <MonthView
          grid={grid}
          month={date.slice(0, 7)}
          today={today}
          items={visible(calendarItems(events, shown, grid[0], grid[41]))}
          colorOf={colorOf}
          onDay={(d) => go('week', d)}
        />
      )}
      {view === 'month' && <Legend goals={goals} categories={categories} events={events} onEdit={() => setDialog({ kind: 'categories' })} />}

      {dialog?.kind === 'event' && (
        <EventDialog
          key={`${dialog.event?.id ?? 'new'}-${dialog.initial ? 'copy' : ''}-${dialog.date}`}
          event={dialog.event}
          date={dialog.date}
          time={dialog.time}
          initial={dialog.initial}
          initialTitle={dialog.title}
          categories={categories}
          top={
            dialog.isNew && (
              <>
                <CycleSwitch cycle={cycle} date={dialog.date} on={false} onChange={(title) => setDialog({ kind: 'newTask', date: dialog.date, time: dialog.time ?? '09:00', title })} />
              </>
            )
          }
          bottom={dialog.isNew && <PlaceTask cycle={cycle} tasks={shown} date={dialog.date} onPick={(task) => setDialog({ kind: 'task', task, date: dialog.date, time: dialog.time ?? '09:00' })} />}
          onDuplicate={(copy) => setDialog({ kind: 'event', event: null, date: copy.date, time: copy.start_time, initial: copy })}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'newTask' && cycle && (
        <CycleTaskDialog
          cycle={cycle}
          goals={goals}
          tactics={tactics}
          date={dialog.date}
          time={dialog.time}
          initialTitle={dialog.title}
          tasks={tasks}
          top={(title: string) => <CycleSwitch cycle={cycle} date={dialog.date} on onChange={() => setDialog({ kind: 'event', event: null, date: dialog.date, time: dialog.time, isNew: true, title })} />}
          bottom={<PlaceTask cycle={cycle} tasks={shown} date={dialog.date} onPick={(task) => setDialog({ kind: 'task', task, date: dialog.date, time: dialog.time })} />}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'categories' && <CategoriesDialog categories={categories} goals={goals} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'task' && cycle && (
        <TaskDialog
          key={dialog.task.id}
          task={tasks.find((x) => x.id === dialog.task.id) ?? dialog.task}
          cycle={cycle}
          goals={goals}
          tactics={tactics}
          tasks={tasks}
          date={dialog.date}
          time={dialog.time}
          onDuplicate={(copy) => setDialog({ kind: 'task', task: copy, date: copy.planned_date ?? dialog.date, time: copy.start_time ?? dialog.time })}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  )
}

// ---------- creating: event or task of the cycle ----------

/**
 * "Del ciclo" switch at the top of the create window. On = a task of the
 * cycle (counts in %, shows in Tasks, Day, Home…); off = a calendar event.
 * Only offered when the day is inside the active cycle.
 */
function CycleSwitch({ cycle, date, on, onChange }: { cycle: Cycle | null; date: ISODate; on: boolean; onChange: (title: string) => void }) {
  const { t } = useI18n()
  const c = t.calendar
  if (!cycle) return null
  const week = weekNumberOf(cycle, date)
  if (week < 1 || week > cycle.length_weeks) return <p className="muted small-text">{c.cycleSwitchOutside}</p>
  return (
    <div className="cycle-switch">
      <label className="row">
        <input
          type="checkbox"
          role="switch"
          checked={on}
          onChange={(e) => {
            const title = (e.currentTarget.closest('.modal')?.querySelector('input[data-title]') as HTMLInputElement | null)?.value ?? ''
            onChange(title)
          }}
        />
        <strong>{c.cycleSwitch}</strong>
      </label>
      <span className="muted small-text">{on ? c.cycleSwitchOn : c.cycleSwitchOff}</span>
    </div>
  )
}

/** "Or place a task of this week" (tasks without a time yet), at the bottom of the create window. */
function PlaceTask({ cycle, tasks, date, onPick }: { cycle: Cycle | null; tasks: Task[]; date: ISODate; onPick: (task: Task) => void }) {
  const { t } = useI18n()
  const c = t.calendar
  const week = cycle ? weekNumberOf(cycle, date) : 0
  const options = byPriority(tasks.filter((x) => x.week_number === week && x.status === 'todo' && !(x.planned_date && x.start_time)))
  if (options.length === 0) return null
  return (
    <details className="place-task">
      <summary className="small-text">{c.placeTask} ({options.length})</summary>
      <div className="row">
        {options.map((task) => (
          <button key={task.id} type="button" className="chip" onClick={() => onPick(task)}>
            {task.title}
          </button>
        ))}
      </div>
    </details>
  )
}

/** A new task of the cycle, created from the calendar (with a day and a time). */
function CycleTaskDialog({
  cycle,
  goals,
  tactics,
  date,
  time,
  initialTitle,
  tasks,
  top,
  bottom,
  onClose,
}: {
  cycle: Cycle
  goals: Goal[]
  tactics: Tactic[]
  /** All tasks of the cycle (to pick existing ones for a session). */
  tasks: Task[]
  date: ISODate
  time: string
  initialTitle?: string
  top: (title: string) => React.ReactNode
  bottom: React.ReactNode
  onClose: () => void
}) {
  const { t, date: fmtDate } = useI18n()
  const c = t.calendar
  const e = t.tasks.edit
  const [title, setTitle] = useState(initialTitle ?? '')
  const [tacticId, setTacticId] = useState<string | null>(tactics.find((x) => x.active)?.id ?? null)
  const [priority, setPriority] = useState<TaskPriority>('medium')
  const [day, setDay] = useState(date)
  const [start, setStart] = useState(time)
  const [hours, setHours] = useState<number | null>(DEFAULT_BLOCK_MINUTES / 60)
  const [subjectId, setSubjectId] = useState<string | null>(null)
  const [target, setTarget] = useState<{ topic_id: string | null; exam_id: string | null }>({ topic_id: null, exam_id: null })
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  // A single task, or a session (block) with several tasks inside.
  const [session, setSession] = useState(false)
  const [newInside, setNewInside] = useState<InsideItem[]>([])
  // Subject of the next line (undefined = the session's).
  const [lineSubject, setLineSubject] = useState<string | null | undefined>(undefined)
  const [lineTarget, setLineTarget] = useState<{ topic_id: string | null; exam_id: string | null }>({ topic_id: null, exam_id: null })
  const [line, setLine] = useState('')
  const [picked, setPicked] = useState<string[]>([])
  const first = weekStart(cycle, 1)
  const last = addDays(weekStart(cycle, cycle.length_weeks), 6)
  const week = weekNumberOf(cycle, day)
  // Open tasks of that week that aren't in a block yet (high priority first).
  const pickable = attachableTasks({ id: '', cycle_id: cycle.id, week_number: week } as Task, tasks, tactics).filter((x) => !picked.includes(x.id))
  const pickedTasks = picked.map((id) => tasks.find((x) => x.id === id)).filter((x): x is Task => Boolean(x) && x!.week_number === week)

  const lineSubjectNow = lineSubject === undefined ? subjectId : lineSubject
  const lineItem = (text: string): InsideItem =>
    lineSubject === undefined ? { title: text } : { title: text, subject_id: lineSubject, topic_id: lineSubject ? lineTarget.topic_id : null, exam_id: lineSubject ? lineTarget.exam_id : null }
  const addLine = () => {
    const text = line.trim()
    if (!text) return
    setNewInside([...newInside, lineItem(text)])
    setLine('')
  }

  const save = async () => {
    if (!title.trim()) return setError(c.needTitle)
    if (week < 1 || week > cycle.length_weeks) return setError(c.cycleSwitchOutside)
    if (!isValidTime(start)) return setError(c.endBeforeStart)
    const data = {
      cycle_id: cycle.id,
      week_number: week,
      title: title.trim(),
      tactic_id: tacticId,
      priority,
      planned_date: day,
      start_time: start,
      planned_hours: hours,
      subject_id: subjectId,
      topic_id: subjectId ? target.topic_id : null,
      exam_id: subjectId ? target.exam_id : null,
      notes,
    }
    // A line still typed in the box counts too.
    const titles = line.trim() ? [...newInside, lineItem(line.trim())] : newInside
    if (session) await repo.createSession(data, titles, pickedTasks.map((x) => x.id))
    else await repo.createTask(data)
    onClose()
  }

  return (
    <Modal title={c.newAt(`${fmtDate(day)} · ${start}`)} onClose={onClose}>
      {top(title)}
      <div className="field">
        <span>{c.whatKind}</span>
        <div className="seg">
          <button type="button" className={!session ? 'on' : undefined} aria-pressed={!session} onClick={() => setSession(false)}>
            {c.singleTask}
          </button>
          <button type="button" className={session ? 'on' : undefined} aria-pressed={session} onClick={() => setSession(true)}>
            {c.sessionWithTasks}
          </button>
        </div>
        <span className="muted small-text">{session ? c.sessionHint : c.singleTaskHint}</span>
      </div>
      <label className="field">
        <span>{session ? c.sessionName : c.titleField}</span>
        <input
          autoFocus
          data-title
          value={title}
          placeholder={session ? c.sessionPlaceholder : t.tasks.newPlaceholder.replace(/ \(.*\)$/, '')}
          onChange={(x) => setTitle(x.target.value)}
        />
      </label>
      <label className="field">
        <span>{t.projects.goal}</span>
        <TacticSelect goals={goals} tactics={tactics} value={tacticId} onChange={setTacticId} />
      </label>
      <div className="field">
        <span>{e.priority}</span>
        <div className="row">
          {TASK_PRIORITIES.map((p) => (
            <button key={p} type="button" aria-pressed={priority === p} className={`chip prio-chip${priority === p ? ' on' : ''}`} onClick={() => setPriority(p)}>
              <span className={`prio-dot prio-${p}`} /> {e.priorities[p]}
            </button>
          ))}
        </div>
      </div>
      <div className="row">
        <label className="field">
          <span>{c.date}</span>
          <DateInput min={first} max={last} value={day} onChange={(v) => v && setDay(v)} />
        </label>
        <label className="field">
          <span>{c.start}</span>
          <TimeInput value={start} onChange={setStart} />
        </label>
        <label className="field">
          <span>{c.duration}</span>
          <NumberField className="num small" value={hours} placeholder="1" onChange={setHours} />
        </label>
      </div>
      <div className="row">
        <label className="field">
          <span>{e.subject}</span>
          <SubjectSelect
            value={subjectId}
            onChange={(id) => {
              setSubjectId(id)
              setTarget({ topic_id: null, exam_id: null })
            }}
          />
        </label>
        {subjectId && (
          <label className="field">
            <span>{t.students.studyFor}</span>
            <StudyTargetSelect subjectId={subjectId} value={target} onChange={setTarget} />
          </label>
        )}
      </div>

      {session && (
        <div className="field session-tasks">
          <span>{c.insideTitle}</span>
          {newInside.length + pickedTasks.length === 0 ? (
            <p className="muted small-text">{c.insideEmpty}</p>
          ) : (
            <ul className="block-task-list">
              {newInside.map((x, i) => {
                const sid = x.subject_id === undefined ? subjectId : x.subject_id
                return (
                <li key={`n${i}`}>
                  <span>☐</span>
                  <span className="grow">
                    {x.title} {sid && <SubjectTag id={sid} />}
                  </span>
                  <button type="button" className="link" aria-label={t.blocks.takeOut(x.title)} onClick={() => setNewInside(newInside.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </li>
                )
              })}
              {pickedTasks.map((x) => (
                <li key={x.id}>
                  <span>☐</span>
                  <PriorityDot priority={x.priority} />
                  <span className="grow">{x.title}</span>
                  <button type="button" className="link" aria-label={t.blocks.takeOut(x.title)} onClick={() => setPicked(picked.filter((id) => id !== x.id))}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="row">
            <input
              className="grow"
              value={line}
              placeholder={c.insideNew}
              aria-label={c.insideNew}
              onChange={(x) => setLine(x.target.value)}
              onKeyDown={(x) => {
                if (x.key === 'Enter') {
                  x.preventDefault()
                  addLine()
                }
              }}
            />
            <button type="button" className="btn" onClick={addLine}>
              + {t.common.add}
            </button>
          </div>
          <div className="row small-text block-subject">
            <span className="muted">{t.blocks.subjectOfNew}</span>
            <SubjectSelect
              value={lineSubjectNow}
              onChange={(id) => {
                setLineSubject(id)
                setLineTarget({ topic_id: null, exam_id: null })
              }}
            />
            {lineSubjectNow && lineSubject !== undefined && <StudyTargetSelect subjectId={lineSubjectNow} value={lineTarget} onChange={setLineTarget} />}
          </div>
          {pickable.length > 0 && (
            <select value="" aria-label={t.blocks.addExisting} onChange={(x) => x.target.value && setPicked([...picked, x.target.value])}>
              <option value="">{t.blocks.addExisting}</option>
              {pickable.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.priority === 'high' ? '🔴 ' : ''}
                  {x.title}
                </option>
              ))}
            </select>
          )}
          <span className="muted small-text">{c.insideHint}</span>
        </div>
      )}

      <label className="field">
        <span>{e.notes}</span>
        <textarea className="textarea" rows={3} placeholder={e.notesPlaceholder} value={notes} onChange={(x) => setNotes(x.target.value)} />
      </label>
      {error && <p className="bad">{error}</p>}
      <div className="row">
        <button className="btn primary" onClick={save}>
          {t.common.save}
        </button>
        <button className="btn" onClick={onClose}>
          {t.common.cancel}
        </button>
      </div>
      {bottom}
    </Modal>
  )
}

// ---------- show / hide groups ----------

/** One switch per group: on = shown. Tap to hide or show. */
function GroupSwitches({
  groups,
  hidden,
  onToggle,
  onShowAll,
}: {
  groups: { key: CalendarGroup; name: string; color: string }[]
  hidden: Set<string>
  onToggle: (g: CalendarGroup) => void
  onShowAll: () => void
}) {
  const { t } = useI18n()
  const c = t.calendar
  const anyHidden = groups.some((g) => hidden.has(g.key))
  return (
    <div className="row group-switches" title={c.groupHint}>
      <span className="muted small-text">{c.showLabel}</span>
      {groups.map((g) => {
        const on = !hidden.has(g.key)
        return (
          <button key={g.key} type="button" className={on ? 'chip group-chip on' : 'chip group-chip'} aria-pressed={on} onClick={() => onToggle(g.key)}>
            <span className="dot-color" style={{ background: on ? g.color : 'transparent', borderColor: g.color }} />
            {g.name}
          </button>
        )
      })}
      {anyHidden && (
        <button type="button" className="link small-text" onClick={onShowAll}>
          {c.showAll}
        </button>
      )}
    </div>
  )
}

// ---------- legend ----------

/** What each colour means: goals (for tasks) and your event categories. */
function Legend({ goals, categories, events, onEdit }: { goals: Goal[]; categories: EventCategory[]; events: CalendarEvent[]; onEdit: () => void }) {
  const { t } = useI18n()
  // Events with no colour at all (grey) are listed together.
  const loose = events.some((e) => !e.color)
  return (
    <div className="stack-tight">
      <div className="legend small-text">
        <span className="muted">{t.calendar.legendTasks}</span>
        {goals.map((g, i) => (
          <span key={g.id} className="legend-item">
            <span className="swatch" style={{ background: goalColorOf(g, i) }} /> {g.name}
          </span>
        ))}
        <span className="legend-item">
          <span className="swatch" style={{ background: OTHER_COLOR }} /> {t.common.other}
        </span>
        <Link to="/goals" className="muted">
          {t.calendar.changeColors}
        </Link>
      </div>
      <div className="legend small-text">
        <span className="muted">{t.calendar.legendEvents}</span>
        {categories.map((c) => (
          <span key={c.id} className="legend-item">
            <span className="swatch striped" style={{ background: c.color }} /> {c.name}
          </span>
        ))}
        {loose && (
          <span className="legend-item">
            <span className="swatch striped" style={{ background: EVENT_COLOR }} /> {t.calendar.noCategory}
          </span>
        )}
        <span className="muted">🚩 {t.calendar.kinds.deadline}</span>
        <button className="link" onClick={onEdit}>
          {t.calendar.editCategories}
        </button>
      </div>
    </div>
  )
}

// ---------- colour categories dialog ----------

/** Create, rename, recolour and delete the event categories (e.g. Uni, Gym). */
function CategoriesDialog({ categories, goals, onClose }: { categories: EventCategory[]; goals: Goal[]; onClose: () => void }) {
  const { t } = useI18n()
  return (
    <Modal title={t.calendar.categoriesTitle} onClose={onClose}>
      <AreasEditor categories={categories} goals={goals} />
      <div className="row">
        <Link to="/options" className="small-text">
          {t.options.moreInOptions}
        </Link>
        <button className="btn" onClick={onClose}>
          {t.common.close}
        </button>
      </div>
    </Modal>
  )
}

// ---------- week view ----------

function WeekView({
  days,
  today,
  items,
  colorOf,
  badgeOf,
  insideOf,
  onItem,
  onSlot,
}: {
  days: ISODate[]
  today: ISODate
  items: CalendarItem[]
  colorOf: (i: CalendarItem) => string
  badgeOf: (i: CalendarItem) => string
  insideOf: (i: CalendarItem) => Task[]
  onItem: (i: CalendarItem) => void
  onSlot: (date: ISODate, time: string) => void
}) {
  const { t, locale } = useI18n()
  const timed = items.filter((i) => i.start !== null) as (CalendarItem & {
    start: number
    end: number
  })[]
  // Hours chosen in Options, widened automatically if something is earlier/later.
  const hoursSetting = useLive(async () => (await repo.getSetting('calendarHours')) ?? DEFAULT_CALENDAR_HOURS, [], DEFAULT_CALENDAR_HOURS)
  const startHour = Math.min(hoursSetting.start, ...timed.map((i) => Math.floor(i.start / 60)))
  const endHour = Math.max(hoursSetting.end, ...timed.map((i) => Math.ceil(i.end / 60)))
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i)
  const height = hours.length * HOUR_PX
  const now = new Date()
  const nowMin = now.getHours() * 60 + now.getMinutes()

  const clickSlot = (e: React.MouseEvent<HTMLDivElement>, day: ISODate) => {
    if (e.target !== e.currentTarget) return // clicked a block, not the background
    const y = e.clientY - e.currentTarget.getBoundingClientRect().top
    const minutes = startHour * 60 + Math.floor((y / HOUR_PX) * 2) * 30 // half-hour steps
    onSlot(day, fromMinutes(minutes))
  }

  return (
    <div className="week-scroll">
      <div className="week-grid">
        {/* header row */}
        <div className="wk-corner" />
        {days.map((d) => (
          <div key={d} className={d === today ? 'wk-head today' : 'wk-head'}>
            <span>{formatWeekday(d, locale, 'short')}</span> <strong>{Number(d.slice(8))}</strong>
          </div>
        ))}
        {/* all-day row */}
        <div className="wk-allday-label">{t.calendar.allDay}</div>
        {days.map((d) => (
          <div key={d} className="wk-allday">
            {items
              .filter((i) => i.date === d && i.start === null)
              .map((i) => (
                <CalendarItemButton key={i.key} item={i} color={colorOf(i)} badge={badgeOf(i)} onClick={() => onItem(i)} compact />
              ))}
          </div>
        ))}
        {/* hours */}
        <div className="wk-hours" style={{ height }}>
          {hours.map((h) => (
            <div key={h} className="wk-hour" style={{ height: HOUR_PX }}>
              {String(h).padStart(2, '0')}:00
            </div>
          ))}
        </div>
        {days.map((d) => {
          const dayItems = timed.filter((i) => i.date === d)
          const lanes = layoutDay(dayItems.map((i) => ({ key: i.key, start: i.start, end: i.end })))
          return (
            <div
              key={d}
              className={d === today ? 'wk-col today' : 'wk-col'}
              style={{ height, backgroundSize: `100% ${HOUR_PX}px` }}
              onClick={(e) => clickSlot(e, d)}
            >
              {dayItems.map((i) => {
                const lane = lanes.get(i.key)!
                return (
                  <CalendarItemButton
                    key={i.key}
                    item={i}
                    color={colorOf(i)}
                    inside={insideOf(i)}
                    onClick={() => onItem(i)}
                    style={{
                      top: ((i.start - startHour * 60) / 60) * HOUR_PX,
                      height: Math.max(20, ((i.end - i.start) / 60) * HOUR_PX - 2),
                      left: `${(lane.lane / lane.lanes) * 100}%`,
                      width: `calc(${100 / lane.lanes}% - 2px)`,
                    }}
                  />
                )
              })}
              {d === today && nowMin >= startHour * 60 && nowMin <= endHour * 60 && (
                <div className="now-line" style={{ top: ((nowMin - startHour * 60) / 60) * HOUR_PX }} />
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

// ---------- month view ----------

function MonthView({
  grid,
  month,
  today,
  items,
  colorOf,
  onDay,
}: {
  grid: ISODate[]
  month: string
  today: ISODate
  items: CalendarItem[]
  colorOf: (i: CalendarItem) => string
  onDay: (d: ISODate) => void
}) {
  const { t, locale } = useI18n()
  const MAX = 3
  return (
    <div className="month-grid">
      {grid.slice(0, 7).map((d) => (
        <div key={`h${d}`} className="month-head">
          {formatWeekday(d, locale, 'short')}
        </div>
      ))}
      {grid.map((d) => {
        const dayItems = items.filter((i) => i.date === d)
        return (
          <button key={d} className={`month-cell${d.startsWith(month) ? '' : ' out'}${d === today ? ' today' : ''}`} onClick={() => onDay(d)}>
            <span className="month-day">{Number(d.slice(8))}</span>
            {dayItems.slice(0, MAX).map((i) => (
              <span key={i.key} className={`month-item${i.task?.status === 'done' ? ' done' : ''}`}>
                <span className="dot-color" style={{ background: colorOf(i) }} />
                {i.start !== null && <span className="muted">{fromMinutes(i.start)} </span>}
                {i.kind === 'event' ? i.event!.title : i.task!.title}
              </span>
            ))}
            {dayItems.length > MAX && <span className="muted small-text">{t.calendar.more(dayItems.length - MAX)}</span>}
          </button>
        )
      })}
    </div>
  )
}

// ---------- event dialog ----------

function EventDialog({
  event,
  date,
  time,
  categories,
  initial,
  initialTitle,
  top,
  bottom,
  onDuplicate,
  onClose,
}: {
  event: CalendarEvent | null
  date: ISODate
  time: string | null
  categories: EventCategory[]
  /** A copy to start from ("Duplicar"). */
  initial?: repo.NewEvent
  initialTitle?: string
  top?: React.ReactNode
  bottom?: React.ReactNode
  /** "Duplicar": opens a new event with the same details. */
  onDuplicate?: (copy: repo.NewEvent) => void
  onClose: () => void
}) {
  const { t } = useI18n()
  const c = t.calendar
  const start = time ?? '09:00'
  const [f, setF] = useState<repo.NewEvent>(
    event ?? initial ?? {
      title: initialTitle ?? '',
      date,
      start_time: start,
      end_time: fromMinutes(toMinutes(start) + DEFAULT_BLOCK_MINUTES),
      repeat_weekly: false,
      repeat_until: null,
      notes: '',
      kind: 'other',
    },
  )
  const [error, setError] = useState('')
  const set = (patch: Partial<repo.NewEvent>) => setF({ ...f, ...patch })
  const allDay = f.start_time === null

  const save = async () => {
    if (!f.title.trim()) return setError(c.needTitle)
    if (!allDay && (!f.start_time || !f.end_time || !isValidTime(f.start_time) || !isValidTime(f.end_time) || f.end_time <= f.start_time)) {
      return setError(c.endBeforeStart)
    }
    const data = {
      ...f,
      title: f.title.trim(),
      repeat_until: f.repeat_weekly ? f.repeat_until || null : null,
    }
    if (event) await repo.updateEvent(event.id, data)
    else await repo.createEvent(data)
    onClose()
  }
  const remove = async () => {
    if (event && confirm(c.confirmDeleteEvent(event.title))) {
      await repo.deleteEvent(event.id)
      onClose()
    }
  }

  return (
    <Modal title={event ? c.editEvent : initial ? c.copyTitle : c.newEvent} onClose={onClose}>
      {top}
      {initial && <p className="note small-text">{c.copyHint}</p>}
      <label className="field">
        <span>{c.titleField}</span>
        <input autoFocus data-title value={f.title} placeholder={c.eventPlaceholder} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <div className="row">
        <label className="field">
          <span>{c.date}</span>
          <DateInput value={f.date} onChange={(v) => v && set({ date: v })} />
        </label>
        {!allDay && (
          <>
            <label className="field">
              <span>{c.start}</span>
              <TimeInput value={f.start_time ?? ''} onChange={(v) => set({ start_time: v })} />
            </label>
            <label className="field">
              <span>{c.end}</span>
              <TimeInput value={f.end_time ?? ''} onChange={(v) => set({ end_time: v })} />
            </label>
          </>
        )}
      </div>
      <label className="row">
        <input
          type="checkbox"
          checked={allDay}
          onChange={(e) =>
            set(
              e.target.checked
                ? { start_time: null, end_time: null }
                : {
                    start_time: start,
                    end_time: fromMinutes(toMinutes(start) + 60),
                  },
            )
          }
        />
        {c.allDayCheck}
      </label>
      <div className="row">
        <label className="row">
          <input type="checkbox" checked={f.repeat_weekly} onChange={(e) => set({ repeat_weekly: e.target.checked })} />
          {c.repeatWeekly}
        </label>
        {f.repeat_weekly && (
          <label className="field">
            <span>{c.until}</span>
            <DateInput min={f.date} value={f.repeat_until ?? ''} onChange={(v) => set({ repeat_until: v || null })} />
          </label>
        )}
      </div>
      {event?.repeat_weekly && <p className="muted small-text">↻ {c.repeatsNote}</p>}
      <label className="field">
        <span>{c.notes}</span>
        <input value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
      </label>
      <div className="field">
        <span>{c.kindLabel}</span>
        <div className="seg">
          {(['class', 'deadline', 'other'] as const).map((k) => (
            <button
              key={k}
              type="button"
              className={(f.kind ?? 'other') === k ? 'on' : undefined}
              aria-pressed={(f.kind ?? 'other') === k}
              onClick={() => set({ kind: k })}
            >
              {c.kinds[k]}
            </button>
          ))}
        </div>
        <span className="muted small-text">{c.kindHint}</span>
      </div>
      {categories.some(isPickableArea) && (
        <div className="field">
          <span>{c.category}</span>
          <div className="row">
            {[null, ...categories.filter(isPickableArea)].map((cat) => {
              const on = (f.category_id ?? null) === (cat?.id ?? null)
              return (
                <button
                  key={cat?.id ?? 'none'}
                  type="button"
                  className={on ? 'chip on' : 'chip'}
                  aria-pressed={on}
                  onClick={() => set(cat ? { category_id: cat.id, color: cat.color } : { category_id: null })}
                >
                  {cat && <span className="dot-color" style={{ background: cat.color }} />}
                  {cat ? cat.name : c.noCategory}
                </button>
              )
            })}
          </div>
        </div>
      )}
      {!f.category_id && (
        <div className="field">
          <span>{c.color}</span>
          <ColorPicker value={f.color ?? null} auto={EVENT_COLOR} label={c.color} autoLabel={c.autoColor} onChange={(color) => set({ color })} />
        </div>
      )}
      {error && <p className="bad">{error}</p>}
      <div className="row spread">
        <div className="row">
          <button className="btn primary" onClick={save}>
            {t.common.save}
          </button>
          <button className="btn" onClick={onClose}>
            {t.common.cancel}
          </button>
        </div>
        {event && (
          <div className="row">
            {onDuplicate && (
              <button
                className="btn"
                onClick={() => {
                  // The form as it is now, without the event's own id (a copy is a new event).
                  const { id: _id, created_at: _c, updated_at: _u, ...rest } = f as CalendarEvent
                  onDuplicate({ ...rest, ics_uid: null })
                }}
              >
                ⧉ {c.duplicate}
              </button>
            )}
            <button className="link danger" onClick={remove}>
              {t.common.delete}
            </button>
          </div>
        )}
      </div>
      {bottom}
    </Modal>
  )
}

// ---------- task dialog (place / move / tick a task) ----------

function TaskDialog({
  task,
  cycle,
  goals,
  tactics,
  tasks,
  date,
  time,
  onDuplicate,
  onClose,
}: {
  task: Task
  cycle: Cycle
  goals: Goal[]
  tactics: Tactic[]
  tasks: Task[]
  date: ISODate
  time: string
  /** Called with the new copy after "Duplicar". */
  onDuplicate: (copy: Task) => void
  onClose: () => void
}) {
  const { t, date: fmtDate } = useI18n()
  const c = t.calendar
  const [details, setDetails] = useState(false)
  const duplicate = async () => {
    // A fresh copy: same week, details and time, not yet done; then it opens.
    const copy = await repo.createTask({
      cycle_id: task.cycle_id,
      week_number: task.week_number,
      title: task.title,
      tactic_id: task.tactic_id,
      planned_date: task.planned_date,
      start_time: task.start_time ?? null,
      planned_hours: task.planned_hours,
      notes: task.notes,
      subject_id: task.subject_id ?? null,
      topic_id: task.topic_id ?? null,
      exam_id: task.exam_id ?? null,
      priority: task.priority ?? null,
      project_id: task.project_id ?? null,
      kind: 'todo',
    })
    onDuplicate(copy)
  }
  // A task must stay inside its own cycle week.
  const weekDays = weekDates(weekStart(cycle, task.week_number))
  const [day, setDay] = useState(weekDays.includes(date) ? date : weekDays[0])
  const [start, setStart] = useState(task.start_time ?? time)
  const [hours, setHours] = useState<number | null>(task.planned_hours ?? DEFAULT_BLOCK_MINUTES / 60)
  const [error, setError] = useState('')

  const save = async () => {
    if (!isValidTime(start)) return setError(c.endBeforeStart)
    await repo.updateTask(task.id, {
      planned_date: day,
      start_time: start,
      planned_hours: hours,
    })
    onClose()
  }
  const unschedule = async () => {
    await repo.updateTask(task.id, { planned_date: null, start_time: null })
    onClose()
  }

  if (details) return <TaskDetail task={task} onClose={onClose} />

  return (
    <Modal title={task.title} onClose={onClose}>
      <p className="muted small-text">{tacticLabel(task.tactic_id, goals, tactics, t.common.other)}</p>
      <div className="row">
        {isBlock(task, tactics) ? (
          <span className="row small-text">
            <StatusBadge status={task.status} />
            <Link to="/day?view=close">{t.blocks.markInClosing} →</Link>
          </span>
        ) : (
          <>
            <StatusButtons task={task} minimum={minimumOf(task.tactic_id, tactics)} />
            <CausePicker task={task} />
          </>
        )}
        {task.status === 'todo' && (
          <Link className="btn" to={`/focus?task=${task.id}`}>
            ▶ {t.nav.focus}
          </Link>
        )}
        <Link className="small-text" to={`/tasks?week=${task.week_number}`}>
          {c.openInTasks}
        </Link>
      </div>
      {isBlock(task, tactics) && <BlockTasks block={task} tasks={tasks} tactics={tactics} canAdd />}
      <div className="row">
        <SubjectSelect value={task.subject_id ?? null} onChange={(id) => repo.updateTask(task.id, { subject_id: id, topic_id: null, exam_id: null })} />
        <StudyTargetSelect
          subjectId={task.subject_id ?? null}
          value={{ topic_id: task.topic_id ?? null, exam_id: task.exam_id ?? null }}
          onChange={(target) => repo.updateTask(task.id, target)}
        />
      </div>
      <div className="row">
        <label className="field">
          <span>{c.date}</span>
          <select value={day} onChange={(e) => setDay(e.target.value)}>
            {weekDays.map((d) => (
              <option key={d} value={d}>
                {fmtDate(d)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{c.start}</span>
          <TimeInput value={start} onChange={(v) => setStart(v)} />
        </label>
        <label className="field">
          <span>{c.duration}</span>
          <NumberField className="num small" value={hours} placeholder="1" onChange={setHours} />
        </label>
      </div>
      {error && <p className="bad">{error}</p>}
      <div className="row spread">
        <div className="row">
          <button className="btn primary" onClick={save}>
            {t.common.save}
          </button>
          <button className="btn" onClick={onClose}>
            {t.common.cancel}
          </button>
        </div>
        <div className="row">
          {!isBlock(task, tactics) && (
            <button className="btn" onClick={() => setDetails(true)}>
              {c.moreDetails}
            </button>
          )}
          <button className="btn" onClick={duplicate}>
            ⧉ {c.duplicate}
          </button>
          {task.start_time && (
            <button className="link" onClick={unschedule}>
              {c.unschedule}
            </button>
          )}
          <button
            className="link danger"
            onClick={async () => {
              if (!confirm(t.tasks.confirmDelete(task.title))) return
              await repo.deleteTask(task.id)
              onClose()
            }}
          >
            {t.common.delete}
          </button>
        </div>
      </div>
    </Modal>
  )
}
