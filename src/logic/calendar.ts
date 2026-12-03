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
  /** Column among items that start at about the same time. */
  lane: number
  lanes: number
  /** Layer: 0 = bottom; an item starting inside a longer one goes one layer up. */
  depth: number
}

/** Items starting less than this after another one share the width (columns); later ones go on top. */
export const SAME_START_MINUTES = 30

/**
 * Layout for one day's timed items, in LAYERS (decided with the owner): the
 * main (earlier, longer) item stays below at full width, and an item that
 * starts inside it is drawn on top, a bit to the right, so both stay
 * readable. Items that start at about the same time (< 30 min apart) share
 * the width side by side instead.
 */
export function layoutDay(items: { key: string; start: number; end: number }[]): Map<string, DayLayout> {
  const sorted = [...items].sort((a, b) => a.start - b.start || b.end - a.end)
  const placed: { key: string; start: number; end: number; lane: number; depth: number; group: { lanes: number } }[] = []
  for (const item of sorted) {
    const active = placed.filter((p) => p.end > item.start)
    const parents = active.filter((p) => item.start - p.start >= SAME_START_MINUTES)
    const depth = parents.length ? Math.max(...parents.map((p) => p.depth)) + 1 : 0
    const siblings = active.filter((p) => p.depth === depth && item.start - p.start < SAME_START_MINUTES)
    const used = new Set(siblings.map((p) => p.lane))
    let lane = 0
    while (used.has(lane)) lane++
    // Siblings share one group (its number of columns).
    const group = siblings[0]?.group ?? { lanes: 0 }
    for (const p of siblings) if (p.group !== group) { group.lanes = Math.max(group.lanes, p.group.lanes); p.group = group }
    group.lanes = Math.max(group.lanes, lane + 1)
    placed.push({ ...item, lane, depth, group })
  }
  return new Map(placed.map((p) => [p.key, { lane: p.lane, lanes: p.group.lanes, depth: p.depth }]))
}

/** How far right each layer moves (% of the column). */
export const LAYER_INDENT = 14

/** CSS position (left, width, z-index) of an item in its day column. */
export function layoutBox(l: DayLayout): { left: string; width: string; zIndex: number } {
  const indent = Math.min(l.depth * LAYER_INDENT, 56)
  const width = (100 - indent) / l.lanes
  return {
    left: `${indent + l.lane * width}%`,
    width: `calc(${width}% - 2px)`,
    zIndex: 1 + l.depth * 10 + l.lane,
  }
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
