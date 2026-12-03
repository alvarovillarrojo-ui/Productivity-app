// A one-day mini calendar for Home ("Today", "Tomorrow"): classes, events,
// blocks of the plan (with the tasks inside them) and tasks with a time, by
// hour; above it, things for the whole day (deadlines, exams without a time);
// below it, the tasks of that day without a time. Tap a task or a block to
// open it; tap an event to see it in the calendar.
import { useNavigate } from 'react-router-dom'
import type { CalendarEvent, Goal, ISODate, Tactic, Task } from '../data/types'
import { useI18n } from '../i18n'
import { calendarItems, layoutBox, layoutDay, type CalendarItem } from '../logic/calendar'
import { isBlock, tasksInBlock } from '../logic/taskActions'
import { projectIdOfEvent } from '../logic/projects'
import CalendarItemButton from './CalendarItemButton'
import { useReminderOpener } from './Reminders'
import { eventColorOf, goalColorOf } from './colors'
import { minimumOf, tacticLabel } from './TacticSelect'
import TaskRow from './TaskRow'

const HOUR_PX = 34
/** Hours shown at least (widened if something is earlier or later). */
const FROM_HOUR = 8
const TO_HOUR = 21
const OTHER_COLOR = '#94a3b8'

interface Props {
  day: ISODate
  title: string
  /** Under the title (default: the date). */
  subtitle?: string
  isToday: boolean
  events: CalendarEvent[]
  /** All tasks of the cycle (the day's are picked here). */
  tasks: Task[]
  goals: Goal[]
  tactics: Tactic[]
  /** Opens a task or block (the task panel). */
  onTask: (task: Task) => void
  /** Subject of an exam event, to open it. */
  subjectOfEvent: (id: string) => string | null
}

export default function DayTimeline({ day, title, subtitle, isToday, events, tasks, goals, tactics, onTask, subjectOfEvent }: Props) {
  const { t, date } = useI18n()
  const navigate = useNavigate()
  const goalColor = new Map(goals.map((g, i) => [g.id, goalColorOf(g, i)]))
  const tacticGoal = new Map(tactics.map((x) => [x.id, x.goal_id]))
  const colorOf = (i: CalendarItem) => {
    if (i.kind === 'event') return eventColorOf(i.event!)
    const goalId = i.task?.tactic_id ? tacticGoal.get(i.task.tactic_id) : undefined
    return (goalId !== undefined && goalColor.get(goalId)) || OTHER_COLOR
  }

  // Tasks inside a block are shown by the block, not on their own.
  const ids = new Set(tasks.map((x) => x.id))
  const shown = tasks.filter((x) => !(x.block_id && ids.has(x.block_id)))
  const items = calendarItems(events, shown, day, day)
  const timed = items.filter((i) => i.start !== null) as (CalendarItem & { start: number; end: number })[]
  const allDayEvents = items.filter((i) => i.start === null && i.kind === 'event')
  const untimedTasks = items.filter((i) => i.start === null && i.kind === 'task').map((i) => i.task!)

  const startHour = Math.min(FROM_HOUR, ...timed.map((i) => Math.floor(i.start / 60)))
  const endHour = Math.max(TO_HOUR, ...timed.map((i) => Math.ceil(i.end / 60)))
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i)
  const height = hours.length * HOUR_PX
  // A title line is ~17 px: that many minutes of this smaller grid.
  const lanes = layoutDay(timed.map((i) => ({ key: i.key, start: i.start, end: i.end })), Math.ceil((17 / HOUR_PX) * 60))
  const now = new Date()
  const nowMin = now.getHours() * 60 + now.getMinutes()

  const reminders = useReminderOpener()
  const open = (i: CalendarItem) => {
    if (i.kind === 'task') return onTask(i.task!)
    if (reminders.open(i.event!.id)) return
    const projectId = projectIdOfEvent(i.event!.id)
    if (projectId) return navigate(`/projects/${projectId}`)
    const subjectId = subjectOfEvent(i.event!.id)
    if (subjectId) return navigate(`/students/${subjectId}`)
    navigate(`/calendar?view=week&date=${day}`)
  }

  return (
    <div className="card day-timeline">
      <div className="row spread">
        <h2>{title}</h2>
        <span className="muted small-text">{subtitle ?? date(day)}</span>
      </div>
      {allDayEvents.length > 0 && (
        <div className="tl-allday">
          {allDayEvents.map((i) => (
            <CalendarItemButton key={i.key} item={i} color={colorOf(i)} compact onClick={() => open(i)} />
          ))}
        </div>
      )}
      {timed.length === 0 ? (
        <p className="muted small-text">{t.home.nothingAtTime}</p>
      ) : (
        <div className="tl-grid" style={{ height }}>
          <div className="tl-hours">
            {hours.map((h) => (
              <div key={h} className="tl-hour" style={{ height: HOUR_PX }}>
                {String(h).padStart(2, '0')}
              </div>
            ))}
          </div>
          <div className="tl-col" style={{ height, backgroundSize: `100% ${HOUR_PX}px` }}>
            {timed.map((i) => {
              const lane = lanes.get(i.key)!
              return (
                <CalendarItemButton
                  key={i.key}
                  item={i}
                  color={colorOf(i)}
                  inside={i.task ? tasksInBlock(i.task.id, tasks) : []}
                  short={i.end - lane.top <= 40}
                  onClick={() => open(i)}
                  style={{
                    top: ((lane.top - startHour * 60) / 60) * HOUR_PX,
                    height: Math.max(18, ((i.end - lane.top) / 60) * HOUR_PX - 2, lane.top > i.start ? 17 : 0),
                    ...layoutBox(lane),
                  }}
                />
              )
            })}
            {isToday && nowMin >= startHour * 60 && nowMin <= endHour * 60 && (
              <div className="now-line" style={{ top: ((nowMin - startHour * 60) / 60) * HOUR_PX }} />
            )}
          </div>
        </div>
      )}
      {untimedTasks.length > 0 && (
        <>
          <h3 className="small-text muted">{t.home.noTime}</h3>
          <ul className="task-list">
            {untimedTasks.map((x) => (
              <TaskRow
                key={x.id}
                task={x}
                readOnly={isBlock(x, tactics)}
                context={tacticLabel(x.tactic_id, goals, tactics, t.common.other)}
                minimum={minimumOf(x.tactic_id, tactics)}
                showDate={false}
              />
            ))}
          </ul>
        </>
      )}
      {reminders.dialog}
    </div>
  )
}
