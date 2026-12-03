import { describe, expect, it } from 'vitest'
import type { CalendarEvent, Task } from '../data/types'
import { addMonths, calendarItems, eventDates, fromMinutes, groupEventsByTitle, isValidTime, layoutBox, layoutDay, monthGrid, toMinutes } from './calendar'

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

describe('layoutDay (layers)', () => {
  it('items starting at about the same time share the width; others full width', () => {
    const l = layoutDay([
      { key: 'a', start: 540, end: 600 },
      { key: 'b', start: 555, end: 630 },
      { key: 'c', start: 700, end: 760 },
    ])
    expect(l.get('a')).toEqual({ lane: 0, lanes: 2, depth: 0 })
    expect(l.get('b')).toEqual({ lane: 1, lanes: 2, depth: 0 })
    expect(l.get('c')).toEqual({ lane: 0, lanes: 1, depth: 0 })
  })
  it('an item starting inside a longer one goes on top, one layer up', () => {
    const l = layoutDay([
      { key: 'main', start: 540, end: 720 },
      { key: 'in', start: 600, end: 660 },
      { key: 'in2', start: 630, end: 690 },
    ])
    expect(l.get('main')).toEqual({ lane: 0, lanes: 1, depth: 0 })
    expect(l.get('in')).toEqual({ lane: 0, lanes: 1, depth: 1 })
    expect(l.get('in2')).toEqual({ lane: 0, lanes: 1, depth: 2 })
  })
  it('two items starting together inside a main one share its upper layer', () => {
    const l = layoutDay([
      { key: 'main', start: 540, end: 720 },
      { key: 'x', start: 600, end: 660 },
      { key: 'y', start: 600, end: 630 },
    ])
    expect(l.get('x')).toEqual({ lane: 0, lanes: 2, depth: 1 })
    expect(l.get('y')).toEqual({ lane: 1, lanes: 2, depth: 1 })
  })
  it('places them: indented by layer, higher layers on top', () => {
    expect(layoutBox({ lane: 0, lanes: 1, depth: 0 })).toEqual({ left: '0%', width: 'calc(100% - 2px)', zIndex: 1 })
    expect(layoutBox({ lane: 1, lanes: 2, depth: 1 })).toEqual({ left: '57%', width: 'calc(43% - 2px)', zIndex: 12 })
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
