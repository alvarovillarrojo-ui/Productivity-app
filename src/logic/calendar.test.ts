import { describe, expect, it } from 'vitest'
import type { CalendarEvent, Task } from '../data/types'
import { addMonths, calendarItems, canCopyOrDelete, canDrag, dropStart, eventDates, fromMinutes, groupEventsByTitle, isValidTime, layoutBox, layoutDay, monthGrid, toMinutes, resizeTo, lastDayOf } from './calendar'

const event = (over: Partial<CalendarEvent> = {}): CalendarEvent => ({
  id: 'e', title: 'Class', date: '2026-11-10', start_time: '09:00', end_time: '10:30',
  repeat_weekly: false, repeat_until: null, notes: '', created_at: '', updated_at: '', ...over,
})
const task = (over: Partial<Task> = {}): Task => ({
  id: 't', cycle_id: 'c', week_number: 1, title: 'Study', tactic_id: null, planned_date: '2026-11-11',
  start_time: '10:00', planned_hours: 2, actual_hours: null, status: 'todo', miss_reason: null, notes: '',
  created_at: '', updated_at: '', ...over,
})

describe('times', () => {
  it('converts and validates', () => {
    expect(toMinutes('09:30')).toBe(570)
    expect(fromMinutes(570)).toBe('09:30')
    expect(fromMinutes(-5)).toBe('00:00')
    expect(isValidTime('23:59')).toBe(true)
    expect(isValidTime('24:00')).toBe(false)
    expect(isValidTime('9:30')).toBe(false)
  })
})

describe('repeating events', () => {
  it('a one-off event appears only on its date', () => {
    expect(eventDates(event(), '2026-11-09', '2026-11-15')).toEqual(['2026-11-10'])
    expect(eventDates(event(), '2026-11-16', '2026-11-22')).toEqual([])
  })
  it('a weekly event repeats every 7 days, until its end date', () => {
    const weekly = event({ repeat_weekly: true, repeat_until: '2026-11-24' })
    expect(eventDates(weekly, '2026-11-01', '2026-11-30')).toEqual(['2026-11-10', '2026-11-17', '2026-11-24'])
    expect(eventDates(weekly, '2026-11-16', '2026-11-22')).toEqual(['2026-11-17'])
    expect(eventDates(event({ repeat_weekly: true }), '2027-01-04', '2027-01-10')).toEqual(['2027-01-05'])
  })
})

describe('repeating every 2 weeks or every month', () => {
  it('every 2 weeks: every 14 days', () => {
    const e = event({ repeat_weekly: true, repeat_every: '2weeks' })
    expect(eventDates(e, '2026-11-01', '2026-12-31')).toEqual(['2026-11-10', '2026-11-24', '2026-12-08', '2026-12-22'])
    expect(eventDates(e, '2026-11-16', '2026-11-22')).toEqual([])
  })
  it('every month: same day; the 31st falls on the last day of short months', () => {
    const e = event({ date: '2026-01-31', repeat_weekly: true, repeat_every: 'month', repeat_until: '2026-05-01' })
    expect(eventDates(e, '2026-01-01', '2026-12-31')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30'])
    expect(eventDates(e, '2026-03-30', '2026-04-05')).toEqual(['2026-03-31'])
  })
})

describe('calendar items', () => {
  it('turns events and dated tasks into items, timed by planned hours', () => {
    const items = calendarItems([event()], [task(), task({ id: 'u', planned_date: null })], '2026-11-09', '2026-11-15')
    expect(items.map((i) => [i.kind, i.date, i.start, i.end])).toEqual([
      ['event', '2026-11-10', 540, 630],
      ['task', '2026-11-11', 600, 720],
    ])
  })
  it('a task without a time is an all-day item; without hours it takes 1 h', () => {
    const items = calendarItems([], [task({ start_time: null }), task({ id: 'x', planned_hours: null })], '2026-11-09', '2026-11-15')
    expect(items.map((i) => [i.start, i.end])).toEqual([[null, null], [600, 660]])
  })
})

describe('layoutDay (layers, never columns)', () => {
  it('an item overlapping nothing is full width at its time', () => {
    const l = layoutDay([{ key: 'a', start: 540, end: 600 }, { key: 'b', start: 700, end: 760 }])
    expect(l.get('a')).toEqual({ depth: 0, top: 540 })
    expect(l.get('b')).toEqual({ depth: 0, top: 700 })
  })
  it('the main (earlier, longer) item stays below; what starts inside goes on top, at its time', () => {
    const l = layoutDay([
      { key: 'in', start: 600, end: 660 },
      { key: 'main', start: 540, end: 720 },
      { key: 'later', start: 690, end: 715 },
    ])
    expect(l.get('main')).toEqual({ depth: 0, top: 540 })
    expect(l.get('in')).toEqual({ depth: 1, top: 600 })
    expect(l.get('later')).toEqual({ depth: 1, top: 690 }) // "in" has ended: same layer
  })
  it('items starting together pile up like cards: each moves down a title line', () => {
    const l = layoutDay([
      { key: 'a', start: 960, end: 1020 },
      { key: 'b', start: 962, end: 1022 },
      { key: 'c', start: 963, end: 1023 },
    ])
    expect(l.get('a')).toEqual({ depth: 0, top: 960 })
    expect(l.get('b')).toEqual({ depth: 1, top: 982 })
    expect(l.get('c')).toEqual({ depth: 2, top: 1004 })
  })
  it('places them: the bottom full width, layers to the right and on top', () => {
    expect(layoutBox({ depth: 0 })).toEqual({ left: '0%', width: 'calc(100% - 2px)', zIndex: 1 })
    expect(layoutBox({ depth: 1 })).toEqual({ left: '10%', width: 'calc(90% - 2px)', zIndex: 2 })
    expect(layoutBox({ depth: 5 }).left).toBe('30%')
  })
})

describe('month', () => {
  it('grid starts on the Monday before the 1st and has 42 days', () => {
    const grid = monthGrid('2026-11-23') // 1 Nov 2026 is a Sunday
    expect(grid[0]).toBe('2026-10-26')
    expect(grid[6]).toBe('2026-11-01')
    expect(grid).toHaveLength(42)
  })
  it('adds months, keeping the day when possible', () => {
    expect(addMonths('2026-11-23', 1)).toBe('2026-12-23')
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15')
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28')
    expect(addMonths('2026-01-10', -1)).toBe('2025-12-10')
  })
})

describe('events with the same title', () => {
  it('groups them (case and spaces ignored), biggest group first, with their different times', () => {
    const groups = groupEventsByTitle([
      event({ id: 'a', title: 'Corporate Finance', date: '2026-11-12', start_time: '15:00', end_time: '16:30' }),
      event({ id: 'b', title: 'corporate finance ', date: '2026-11-10' }),
      event({ id: 'c', title: 'Corporate Finance', date: '2026-11-17' }),
      event({ id: 'd', title: 'Dentist', start_time: null, end_time: null }),
    ])
    expect(groups.map((g) => [g.title, g.events.map((e) => e.id), g.times])).toEqual([
      ['Corporate Finance', ['b', 'a', 'c'], ['09:00–10:30', '15:00–16:30']],
      ['Dentist', ['d'], [null]],
    ])
  })
})

describe('dragging in the week view', () => {
  const items = (events: CalendarEvent[], tasks: Task[] = []) => calendarItems(events, tasks, '2026-11-09', '2026-11-15')
  it('timed tasks and one-off timed events can be dragged', () => {
    expect(items([event()], [task()]).map(canDrag)).toEqual([true, true])
  })
  it('repeating events, exams, project deadlines, reminders and all-day items cannot', () => {
    const list = items(
      [event({ repeat_weekly: true }), event({ id: 'exam:1' }), event({ id: 'project:p' }), event({ id: 'reminder:r' }), event({ id: 'f', start_time: null, end_time: null })],
      [task({ start_time: null })],
    )
    expect(list.map(canDrag)).toEqual(list.map(() => false))
  })
  it('right-click menu: tasks and own events (even repeating or all day) can be copied or deleted; the app\'s own events cannot', () => {
    const own = items([event({ repeat_weekly: true }), event({ id: 'f', start_time: null, end_time: null })], [task({ start_time: null })])
    expect(own.map(canCopyOrDelete)).toEqual([true, true, true])
    const app = items([event({ id: 'exam:1' }), event({ id: 'project:p' }), event({ id: 'reminder:r' })])
    expect(app.map(canCopyOrDelete)).toEqual([false, false, false])
  })
  it('the drop snaps to 15 minutes and stays inside the day', () => {
    expect(dropStart(9 * 60 + 7, 60)).toBe(9 * 60 + 15 - 15)
    expect(dropStart(9 * 60 + 8, 60)).toBe(9 * 60 + 15)
    expect(dropStart(-30, 60)).toBe(0)
    expect(dropStart(23 * 60 + 50, 90)).toBe(22 * 60 + 30)
  })
})

describe('stretching an item by its edge', () => {
  it('moves only the edge you pull, in 15-min steps, never shorter than 15 min', () => {
    expect(resizeTo('bottom', 11 * 60 + 37, 600, 660)).toEqual({ start: 600, end: 690 }) // 10:00–11:30
    expect(resizeTo('top', 9 * 60 + 2, 600, 660)).toEqual({ start: 540, end: 660 }) // 9:00–11:00
    expect(resizeTo('bottom', 500, 600, 660)).toEqual({ start: 600, end: 615 })
    expect(resizeTo('top', 700, 600, 660)).toEqual({ start: 645, end: 660 })
    expect(resizeTo('bottom', 24 * 60 + 50, 600, 660).end).toBe(24 * 60)
  })
})

describe('blocks of several days', () => {
  it('shows one all-day item on each day it covers, inside the range', () => {
    const b = task({ id: 'b', planned_date: '2026-12-14', end_date: '2026-12-16', start_time: '10:00', kind: 'block' })
    const items = calendarItems([], [b], '2026-12-15', '2026-12-20')
    expect(items.map((i) => [i.date, i.start])).toEqual([['2026-12-15', null], ['2026-12-16', null]])
    expect(calendarItems([], [b], '2026-12-17', '2026-12-20')).toEqual([])
    expect(lastDayOf(b)).toBe('2026-12-16')
    expect(lastDayOf({ planned_date: '2026-12-14', end_date: '2026-12-14' })).toBe('2026-12-14')
  })
})
