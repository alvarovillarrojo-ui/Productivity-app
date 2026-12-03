// The calendar's week view: an hour column and 7 day columns (events, blocks
// with the tasks inside them, tasks with a time), plus an all-day row. Used
// by the Calendar screen and by Day → Week (the planner), which also shows
// each day's free time under its name.
import * as repo from '../data/repo'
import { useLive } from '../data/useLive'
import type { ISODate, Task } from '../data/types'
import { useI18n } from '../i18n'
import { DEFAULT_CALENDAR_HOURS, fromMinutes, layoutBox, layoutDay, type CalendarItem } from '../logic/calendar'
import { formatWeekday } from '../logic/weeks'
import CalendarItemButton from './CalendarItemButton'

const HOUR_PX = 48

export default function WeekView({
  days,
  today,
  items,
  colorOf,
  badgeOf,
  insideOf,
  onItem,
  onSlot,
  freeOf,
}: {
  days: ISODate[]
  today: ISODate
  items: CalendarItem[]
  colorOf: (i: CalendarItem) => string
  badgeOf: (i: CalendarItem) => string
  insideOf: (i: CalendarItem) => Task[]
  onItem: (i: CalendarItem) => void
  /** Tap on an empty slot (nothing happens without it). */
  onSlot?: (date: ISODate, time: string) => void
  /** A line under each day's name, e.g. its free time. */
  freeOf?: (date: ISODate) => string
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
    if (!onSlot || e.target !== e.currentTarget) return // clicked a block, not the background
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
            {freeOf && <small className="wk-free">{freeOf(d)}</small>}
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
          const lanes = layoutDay(dayItems.map((i) => ({ key: i.key, start: i.start, end: i.end })), Math.ceil((17 / HOUR_PX) * 60))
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
                    short={i.end - lane.top <= 40}
                    onClick={() => onItem(i)}
                    style={{
                      top: ((lane.top - startHour * 60) / 60) * HOUR_PX,
                      height: Math.max(20, ((i.end - lane.top) / 60) * HOUR_PX - 2, lane.top > i.start ? 17 : 0),
                      ...layoutBox(lane),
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
