// Calendar calculations: times, repeating events, side-by-side layout of
// overlapping blocks, and the month grid. Pure functions, all tested.
import type { CalendarEvent, ISODate, Task } from '../data/types'
import { addDays, daysBetween, mondayOf } from './weeks'

/** A task without planned hours takes this long in the calendar. */
export const DEFAULT_BLOCK_MINUTES = 60

/** Is this text a time "HH:MM" (00:00–23:59)? */
export function isValidTime(t: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t)
}

/** "09:30" → 570 minutes after midnight. */
export function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return h * 60 + m
}

/** 570 → "09:30" (clamped to the same day). */
export function fromMinutes(min: number): string {
  const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(min)))
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** One thing on one day in the calendar. */
export interface CalendarItem {
  key: string
  kind: 'task' | 'event'
  date: ISODate
  /** Minutes after midnight; null = all day / no time. */
  start: number | null
  end: number | null
  task?: Task
  event?: CalendarEvent
}

/**
 * The days an event happens on between `from` and `to` (both included).
 * A repeating event happens on its first date and then every 7 or 14 days,
 * or on the same day of every month (`repeat_every`).
 */
export function eventDates(event: CalendarEvent, from: ISODate, to: ISODate): ISODate[] {
  if (!event.repeat_weekly) return event.date >= from && event.date <= to ? [event.date] : []
  const last = event.repeat_until && event.repeat_until < to ? event.repeat_until : to
  const dates: ISODate[] = []
  if (event.repeat_every === 'month') {
    // Same day of the month (31st → last day of shorter months), counted from the first date.
    const months = (d: ISODate) => Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7))
    for (let k = Math.max(0, months(from) - months(event.date) - 1); ; k++) {
      const date = addMonths(event.date, k)
      if (date > last) break
      if (date >= from) dates.push(date)
    }
    return dates
  }
  const step = event.repeat_every === '2weeks' ? 14 : 7
  // First occurrence on or after `from`.
  let date = event.date
  if (date < from) date = addDays(event.date, Math.ceil(daysBetween(event.date, from) / step) * step)
  for (; date <= last; date = addDays(date, step)) dates.push(date)
  return dates
}

/** The last day of a task: its end_date for a block of several days, else its day. */
export function lastDayOf(task: Pick<Task, 'planned_date' | 'end_date'>): ISODate | null {
  if (!task.planned_date) return null
  return task.end_date && task.end_date > task.planned_date ? task.end_date : task.planned_date
}

/** Events and dated tasks between two dates, as calendar items. */
export function calendarItems(events: CalendarEvent[], tasks: Task[], from: ISODate, to: ISODate): CalendarItem[] {
  const items: CalendarItem[] = []
  for (const event of events) {
    const start = event.start_time ? toMinutes(event.start_time) : null
    let end = event.end_time ? toMinutes(event.end_time) : null
    if (start !== null && (end === null || end <= start)) end = start + DEFAULT_BLOCK_MINUTES
    for (const date of eventDates(event, from, to)) {
      items.push({ key: `e:${event.id}:${date}`, kind: 'event', date, start, end, event })
    }
  }
  for (const task of tasks) {
    // A block of several days: one "all day" item on each day it covers.
    const last = lastDayOf(task)
    if (task.planned_date && last && last !== task.planned_date) {
      for (let d = task.planned_date < from ? from : task.planned_date; d <= last && d <= to; d = addDays(d, 1)) {
        items.push({ key: `t:${task.id}:${d}`, kind: 'task', date: d, start: null, end: null, task })
      }
      continue
    }
    if (!task.planned_date || task.planned_date < from || task.planned_date > to) continue
    const start = task.start_time ? toMinutes(task.start_time) : null
    const minutes = task.planned_hours ? task.planned_hours * 60 : DEFAULT_BLOCK_MINUTES
    items.push({
      key: `t:${task.id}`,
      kind: 'task',
      date: task.planned_date,
      start,
      end: start === null ? null : Math.min(start + minutes, 24 * 60),
      task,
    })
  }
  return items.sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? -1) - (b.start ?? -1))
}

/** Where an item sits in a day column (see layoutDay). */
export interface DayLayout {
  /** Layer: 0 = bottom; each item that overlaps one below goes one layer up. */
  depth: number
  /**
   * Where its box starts (minutes after midnight). Usually its start time;
   * a bit later when it starts (almost) together with the item below, so
   * that item's title line stays visible, like a pile of cards.
   */
  top: number
}

/** Room left for the title line of the item below (minutes of the grid). */
export const TITLE_MINUTES = 22

/**
 * Layout for one day's timed items, in LAYERS (decided with the owner, never
 * side-by-side columns): items are taken by start time (longer first), and
 * each one goes one layer above the highest item it overlaps, a bit to the
 * right. If it starts less than a title line after the box below, it moves
 * down by that line, so every title stays readable.
 */
export function layoutDay(
  items: { key: string; start: number; end: number }[],
  /** The title line's height in minutes of this grid (taller hours → fewer minutes). */
  titleMinutes = TITLE_MINUTES,
): Map<string, DayLayout> {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end)
  const placed: { key: string; end: number; depth: number; top: number }[] = []
  for (const item of sorted) {
    const below = placed.filter((p) => p.end > item.start)
    let depth = 0
    let top = item.start
    if (below.length) {
      depth = Math.max(...below.map((p) => p.depth)) + 1
      const lowestRoom = Math.max(...below.map((p) => p.top)) + titleMinutes
      // Down to the first free line (its box may then end a little after its
      // real end: readable first; its real time is written inside).
      top = Math.max(item.start, lowestRoom)
    }
    placed.push({ key: item.key, end: item.end, depth, top })
  }
  return new Map(placed.map((p) => [p.key, { depth: p.depth, top: p.top }]))
}

/** How far right each layer starts (% of the column), at most 30%. */
export const layerIndent = (depth: number) => Math.min(depth * 10, 30)

/** CSS position (left, width, z-index) of an item in its day column. */
export function layoutBox(l: Pick<DayLayout, 'depth'>): { left: string; width: string; zIndex: number } {
  const indent = layerIndent(l.depth)
  return { left: `${indent}%`, width: `calc(${100 - indent}% - 2px)`, zIndex: 1 + l.depth }
}

/** The 42 days (6 weeks, Monday first) shown for the month containing `date`. */
export function monthGrid(date: ISODate): ISODate[] {
  const first = `${date.slice(0, 7)}-01`
  const start = mondayOf(first)
  return Array.from({ length: 42 }, (_, i) => addDays(start, i))
}

/** Same day of the month, `n` months later (clamped: 31 Jan + 1 → 28/29 Feb). */
export function addMonths(date: ISODate, n: number): ISODate {
  const [y, m, d] = date.split('-').map(Number)
  const total = y * 12 + (m - 1) + n
  const ny = Math.floor(total / 12)
  const nm = (total % 12) + 1
  const lastDay = new Date(Date.UTC(ny, nm, 0)).getUTCDate()
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(d, lastDay)).padStart(2, '0')}`
}

/** Hours shown in the calendar's week view unless changed in Options. */
export const DEFAULT_CALENDAR_HOURS = { start: 7, end: 23 }

/** Events with the same title (e.g. every "Corporate Finance" class), to change them all at once. */
export interface EventGroup {
  title: string
  events: CalendarEvent[]
  /** The different times they have, e.g. ["09:00–10:30", "15:00–16:30"] (null = all day). */
  times: (string | null)[]
}

/**
 * Groups events by title (ignoring case and spaces at the ends). Biggest
 * groups first, then by title.
 */
export function groupEventsByTitle(events: CalendarEvent[]): EventGroup[] {
  const groups = new Map<string, CalendarEvent[]>()
  for (const e of events) {
    const key = e.title.trim().toLowerCase()
    groups.set(key, [...(groups.get(key) ?? []), e])
  }
  return [...groups.values()]
    .map((list) => {
      const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date))
      const times = [...new Set(sorted.map((e) => (e.start_time ? `${e.start_time}–${e.end_time ?? ''}` : null)))]
      // The spelling most of them use.
      const counts = new Map<string, number>()
      for (const e of sorted) counts.set(e.title.trim(), (counts.get(e.title.trim()) ?? 0) + 1)
      const title = [...counts].sort((a, b) => b[1] - a[1])[0][0]
      return { title, events: sorted, times }
    })
    .sort((a, b) => b.events.length - a.events.length || a.title.localeCompare(b.title))
}

// ---------- dragging in the week view ----------

/** Event ids the app makes from other things (exams `exam:…`, projects `project:…`, reminders `reminder:…`): edited where they come from. */
export const isDerivedEventId = (id: string): boolean => id.includes(':')

/**
 * Can this item be dragged to another day or time in the week view? Tasks
 * and blocks with a time, and one-off events with a time. Repeating events
 * and the app's own events (exams, project deadlines, reminders) open their
 * window instead.
 */
export function canDrag(item: CalendarItem): boolean {
  if (item.start === null || item.end === null) return false
  if (item.kind === 'task') return !!item.task
  const e = item.event
  return !!e && !isDerivedEventId(e.id) && !e.repeat_weekly
}

/**
 * Right-click menu: can this item be duplicated or deleted from the calendar?
 * Tasks, blocks and the user's own events; not the app's own events (exams,
 * project deadlines, reminders), which are changed where they come from.
 */
export function canCopyOrDelete(item: CalendarItem): boolean {
  if (item.kind === 'task') return !!item.task
  return !!item.event && !isDerivedEventId(item.event.id)
}

/** Where a dragged item starts: snapped to `step` minutes and kept inside the day. */
export function dropStart(rawMinutes: number, duration: number, step = 15): number {
  const snapped = Math.round(rawMinutes / step) * step
  return Math.max(0, Math.min(24 * 60 - duration, snapped))
}

/**
 * Stretching an item by its top or bottom edge: the edge goes where the mouse
 * is (snapped to `step`), the other edge stays, and it never gets shorter than
 * `step` minutes or leaves the day.
 */
export function resizeTo(edge: 'top' | 'bottom', rawMinutes: number, start: number, end: number, step = 15): { start: number; end: number } {
  const snapped = Math.round(rawMinutes / step) * step
  if (edge === 'top') return { start: Math.max(0, Math.min(end - step, snapped)), end }
  return { start, end: Math.min(24 * 60, Math.max(start + step, snapped)) }
}
