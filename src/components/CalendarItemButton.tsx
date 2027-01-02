// One item in the calendar (an event, a task or a block of the plan), placed
// by the caller. A block shows the tasks inside it, each with a tick box:
// tap the box to mark the task done (or undo); tap anywhere else to open it.
import * as repo from '../data/repo'
import type { Subject, Task } from '../data/types'
import { useLive } from '../data/useLive'
import { subjectIdsOf, subjectItemsOf } from '../logic/taskActions'
import { subjectColorOf } from './useCalendarEvents'
import { useI18n } from '../i18n'
import { fromMinutes, type CalendarItem } from '../logic/calendar'
import { PriorityDot } from './TaskDetail'
import { reminderIdOfEvent } from '../logic/reminders'

export default function CalendarItemButton({
  item,
  color,
  onClick,
  onMenu,
  style,
  compact,
  badge,
  inside = [],
  short,
  onPointerDown,
  draggable,
  hint,
}: {
  item: CalendarItem
  color: string
  /** e.g. "☑ 1/2" for a block with tasks inside (compact items only). */
  badge?: string
  /** The tasks inside this block, listed under its title. */
  inside?: Task[]
  onClick: () => void
  /** Right click (or long press): a small menu at the pointer. */
  onMenu?: (x: number, y: number) => void
  style?: React.CSSProperties
  compact?: boolean
  /** Its box is short (e.g. moved down in a pile): time and title on one line. */
  short?: boolean
  /** Week view: starts dragging it with the mouse. */
  onPointerDown?: (e: React.PointerEvent<HTMLDivElement>) => void
  /** It can be dragged (grab cursor). */
  draggable?: boolean
  /** While dragged: where it would land ("mié 10:15"). */
  hint?: string
}) {
  const { t } = useI18n()
  const title = item.kind === 'event' ? item.event!.title : item.task!.title
  const status = item.task?.status
  const time = item.start !== null ? `${fromMinutes(item.start)}–${fromMinutes(item.end!)}` : ''
  const lines = compact ? [] : inside
  // The subject(s) to study: its own, or those of the tasks inside a block.
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  const subjectNames = item.task
    ? subjectIdsOf(item.task, inside)
        .map((id) => subjects.find((x) => x.id === id)?.name)
        .filter((n): n is string => !!n)
    : []
  const subjectLabel = subjectNames.join(' · ')
  // Listed one per line (like the tasks inside): its own subjects with their
  // note, then any other subject of the tasks inside.
  const own = item.task ? subjectItemsOf(item.task) : []
  const lineOf = (id: string, note?: string) => {
    const index = subjects.findIndex((x) => x.id === id)
    return index < 0 ? [] : [{ id, name: subjects[index].name, color: subjectColorOf(subjects[index], index), note: note?.trim() }]
  }
  // Each line of the block (a subject can come back with another topic), then
  // the other subjects of the tasks inside.
  const subjectLines = item.task
    ? [
        ...own.flatMap((x) => lineOf(x.subject_id, x.note)),
        ...subjectIdsOf(item.task, inside).filter((id) => !own.some((x) => x.subject_id === id)).flatMap((id) => lineOf(id)),
      ]
    : []
  // A reminder (🔔) is short: its time and text on one line, so it reads even in 30 minutes.
  const reminder = !!item.event && reminderIdOfEvent(item.event.id) !== null
  // Short items (40 min or less, nothing inside) too: time and title on one line.
  const oneLine = reminder || (!compact && short && lines.length === 0) || (!compact && item.start !== null && item.end! - item.start <= 40 && lines.length === 0)
  return (
    <div
      role="button"
      tabIndex={0}
      className={`cal-item ${item.kind}${item.event?.kind === 'deadline' ? ' deadline' : ''}${status ? ` status-${status}` : ''}${compact ? ' compact' : ''}${reminder ? ' reminder' : ''}${oneLine ? ' one-line' : ''}${draggable ? ' can-drag' : ''}${hint !== undefined ? ' dragging' : ''}`}
      style={{ ...style, background: color, borderColor: color }}
      title={[`${time} ${title}`.trim(), ...subjectLines.map((x) => (x.note ? `${x.name} · ${x.note}` : x.name)), ...inside.map((x) => `${x.status === 'done' ? '☑' : '☐'} ${x.title}`)].join('\n')}
      onPointerDown={onPointerDown}
      onContextMenu={
        onMenu
          ? (e) => {
              e.preventDefault()
              e.stopPropagation()
              onMenu(e.clientX, e.clientY)
            }
          : undefined
      }
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      onKeyDown={(e) => {
        if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          onClick()
        }
      }}
    >
      {hint ? <span className="cal-drop-hint">{hint}</span> : null}
      {draggable && !compact ? (
        <>
          <span className="cal-resize top" data-edge="top" aria-hidden />
          <span className="cal-resize bottom" data-edge="bottom" aria-hidden />
        </>
      ) : null}
      <span className="cal-item-title">
        {status === 'done' ? '✓ ' : status === 'partial' ? '½ ' : status === 'missed' ? '✗ ' : ''}
        {item.event?.kind === 'deadline' && !item.event.id.startsWith('exam:') ? '🚩 ' : ''}
        {item.event?.repeat_weekly ? '↻ ' : ''}
        {oneLine && item.start !== null ? `${fromMinutes(item.start)} ` : ''}
        {title}
        {subjectLabel && (compact || oneLine) ? <span className="cal-item-subject-inline"> · {subjectNames.join(' · ')}</span> : null}
        {compact && badge ? <span className="cal-item-badge"> {badge}</span> : null}
      </span>
      {!compact && !oneLine && time && <span className="cal-item-time">{time}</span>}
      {!compact && !oneLine && subjectLines.length > 0 ? (
        <ul className="cal-sub cal-subjects">
          {subjectLines.map((x, i) => (
            <li key={i}>
              <span className="cal-subject-dot" style={{ background: x.color }} aria-hidden />
              <span className="cal-sub-title">
                <strong>{x.name}</strong>
                {x.note ? ` · ${x.note}` : ''}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {lines.length > 0 && (
        <ul className="cal-sub">
          {lines.map((x) => {
            const done = x.status === 'done'
            return (
              <li key={x.id} className={`status-${x.status}`}>
                <button
                  type="button"
                  className="cal-sub-tick"
                  aria-label={t.blocks.tickInside(x.title, done)}
                  title={t.blocks.tickInside(x.title, done)}
                  onClick={(e) => {
                    e.stopPropagation()
                    void repo.setTaskStatus(x.id, done ? 'todo' : 'done')
                  }}
                >
                  {done ? '☑' : '☐'}
                </button>
                <PriorityDot priority={x.priority} />
                <span className="cal-sub-title">{x.title}</span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
