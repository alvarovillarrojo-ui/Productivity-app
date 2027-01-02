// The calendar's week view: an hour column and 7 day columns (events, blocks
// with the tasks inside them, tasks with a time), plus an all-day row. Used
// by the Calendar screen and by Day → Week (the planner), which also shows
// each day's free time under its name.
import { useRef, useState } from 'react'
import * as repo from '../data/repo'
import { useLive } from '../data/useLive'
import type { ISODate, Task } from '../data/types'
import { useI18n } from '../i18n'
import { canDrag, DEFAULT_CALENDAR_HOURS, dropStart, fromMinutes, layoutBox, layoutDay, resizeTo, type CalendarItem } from '../logic/calendar'
import { formatWeekday } from '../logic/weeks'
import CalendarItemButton from './CalendarItemButton'
import { useNow } from './FocusRunner'

const HOUR_PX = 48

export default function WeekView({
  days,
  today,
  items,
  colorOf,
  badgeOf,
  insideOf,
  onItem,
  onMenu,
  onSlot,
  onMove,
  freeOf,
}: {
  days: ISODate[]
  today: ISODate
  items: CalendarItem[]
  colorOf: (i: CalendarItem) => string
  badgeOf: (i: CalendarItem) => string
  insideOf: (i: CalendarItem) => Task[]
  onItem: (i: CalendarItem) => void
  /** Right click on an item: its menu at the pointer (Abrir, Duplicar, Borrar). */
  onMenu?: (i: CalendarItem, x: number, y: number) => void
  /** Tap on an empty slot (nothing happens without it). */
  onSlot?: (date: ISODate, time: string) => void
  /**
   * Drag an item with the mouse to another day/time, or stretch it by its top
   * or bottom edge (then `end` is given). Nothing is draggable without it.
   * Minutes from midnight.
   */
  onMove?: (item: CalendarItem, date: ISODate, start: number, end?: number) => void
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
  // The red line of the current time moves every 30 seconds.
  const now = new Date(useNow(30_000))
  const nowMin = now.getHours() * 60 + now.getMinutes()

  // Dragging with the mouse (not on touch screens, where a finger scrolls).
  // `box`: while stretching an edge, the new start/end shown.
  const [drag, setDrag] = useState<{ key: string; dx: number; dy: number; hint: string; box?: { start: number; end: number } } | null>(null)
  // When a drag or a stretch ended: the click the mouse fires right after is not a tap
  // (on the item, nor on the empty column it ended over, which would open "create").
  const lastDrag = useRef(0)
  const justDragged = { get current() { return Date.now() - lastDrag.current < 400 } }
  const dropAt = (x: number, y: number, grabY: number, duration: number): { day: ISODate; start: number } | null => {
    const col = document.elementsFromPoint(x, y).find((el) => el instanceof HTMLElement && el.dataset.day) as HTMLElement | undefined
    if (!col) return null
    const top = y - grabY - col.getBoundingClientRect().top
    return { day: col.dataset.day as ISODate, start: dropStart(startHour * 60 + (top / HOUR_PX) * 60, duration) }
  }
  // Pulling the top or bottom edge: the other edge stays, the day doesn't change.
  const startResize = (e: React.PointerEvent<HTMLDivElement>, item: CalendarItem & { start: number; end: number }, edge: 'top' | 'bottom') => {
    if (!onMove) return
    const col = e.currentTarget.parentElement!
    const y0 = e.clientY
    let moved = false
    let box = { start: item.start, end: item.end }
    const at = (y: number) => startHour * 60 + ((y - col.getBoundingClientRect().top) / HOUR_PX) * 60
    const move = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.clientY - y0) < 3) return
      moved = true
      box = resizeTo(edge, at(ev.clientY), item.start, item.end)
      setDrag({ key: item.key, dx: 0, dy: 0, hint: `${fromMinutes(box.start)}–${fromMinutes(box.end)}`, box })
    }
    const stop = (save: boolean) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      setDrag(null)
      if (!moved) return
      lastDrag.current = Date.now()
      if (save && (box.start !== item.start || box.end !== item.end)) onMove(item, item.date, box.start, box.end)
    }
    const up = () => stop(true)
    const cancel = () => stop(false)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
  }
  const startDrag = (e: React.PointerEvent<HTMLDivElement>, item: CalendarItem & { start: number; end: number }) => {
    if (!onMove || e.pointerType === 'touch' || e.button !== 0 || !canDrag(item)) return
    if ((e.target as HTMLElement).closest('button')) return // the tick boxes of a block
    e.preventDefault()
    const edge = ((e.target as HTMLElement).closest('[data-edge]') as HTMLElement | null)?.dataset.edge as 'top' | 'bottom' | undefined
    if (edge) return startResize(e, item, edge)
    const x0 = e.clientX
    const y0 = e.clientY
    const grabY = y0 - e.currentTarget.getBoundingClientRect().top
    const duration = item.end - item.start
    let moved = false
    const move = (ev: PointerEvent) => {
      const dx = ev.clientX - x0
      const dy = ev.clientY - y0
      if (!moved && Math.hypot(dx, dy) < 5) return
      moved = true
      const to = dropAt(ev.clientX, ev.clientY, grabY, duration)
      setDrag({ key: item.key, dx, dy, hint: to ? `${formatWeekday(to.day, locale, 'short')} ${fromMinutes(to.start)}` : '' })
    }
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      setDrag(null)
      if (!moved) return
      lastDrag.current = Date.now() // the click that follows is not a tap
      const to = dropAt(ev.clientX, ev.clientY, grabY, duration)
      if (to && !(to.day === item.date && to.start === item.start)) onMove(item, to.day, to.start)
    }
    const cancel = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      setDrag(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
  }

  const clickSlot = (e: React.MouseEvent<HTMLDivElement>, day: ISODate) => {
    if (!onSlot || e.target !== e.currentTarget || justDragged.current) return // clicked a block, not the background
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
                <CalendarItemButton key={i.key} item={i} color={colorOf(i)} badge={badgeOf(i)} inside={insideOf(i)} onClick={() => onItem(i)} onMenu={onMenu && ((x, y) => onMenu(i, x, y))} compact />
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
              data-day={d}
              className={d === today ? 'wk-col today' : 'wk-col'}
              style={{ height, backgroundSize: `100% ${HOUR_PX}px` }}
              onClick={(e) => clickSlot(e, d)}
            >
              {dayItems.map((i) => {
                const lane = lanes.get(i.key)!
                const dragging = drag?.key === i.key
                const box = dragging ? drag.box : undefined
                return (
                  <CalendarItemButton
                    key={i.key}
                    item={i}
                    color={colorOf(i)}
                    inside={insideOf(i)}
                    short={i.end - lane.top <= 40}
                    onClick={() => !justDragged.current && onItem(i)}
                    onMenu={onMenu && ((x, y) => onMenu(i, x, y))}
                    onPointerDown={onMove && canDrag(i) ? (e) => startDrag(e, i) : undefined}
                    draggable={!!onMove && canDrag(i)}
                    hint={dragging ? drag.hint : undefined}
                    style={{
                      top: ((lane.top - startHour * 60) / 60) * HOUR_PX,
                      height: Math.max(20, ((i.end - lane.top) / 60) * HOUR_PX - 2, lane.top > i.start ? 17 : 0),
                      ...layoutBox(lane),
                      ...(box
                        ? { top: ((box.start - startHour * 60) / 60) * HOUR_PX, height: Math.max(12, ((box.end - box.start) / 60) * HOUR_PX - 2), zIndex: 100 }
                        : {}),
                      ...(dragging && !box ? { transform: `translate(${drag.dx}px, ${drag.dy}px)`, zIndex: 100, opacity: 0.85 } : {}),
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
