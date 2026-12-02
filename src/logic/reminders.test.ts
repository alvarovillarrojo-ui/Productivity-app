import { describe, expect, it } from 'vitest'
import type { Reminder } from '../data/types'
import { pendingCount, reminderEvents, reminderIdOfEvent, remindersForDay } from './reminders'
import { calendarItems } from './calendar'
import { busyOn } from './day'

const r = (over: Partial<Reminder>): Reminder => ({
  id: Math.random().toString(36).slice(2), text: 'x', date: '2026-12-02', time: null, days_before: 0, done_at: null,
  created_at: '2026-12-01T10:00:00Z', updated_at: '', ...over,
})

describe('reminders of a day', () => {
  const day = '2026-12-02'
  it('shows late (not done), today (also done) and coming ones inside their window', () => {
    const list = [
      r({ id: 'soon', date: '2026-12-04', days_before: 2 }), // in 2 days, shown 2 days before → yes
      r({ id: 'far', date: '2026-12-05', days_before: 2 }), // in 3 days → not yet
      r({ id: 'today9', time: '09:00' }),
      r({ id: 'today-done', done_at: '2026-12-02T08:00:00Z' }),
      r({ id: 'late', date: '2026-11-30' }),
      r({ id: 'late-done', date: '2026-11-29', done_at: '2026-11-29T20:00:00Z' }),
      r({ id: 'soon-done', date: '2026-12-03', days_before: 3, done_at: '2026-12-01T20:00:00Z' }),
    ]
    const shown = remindersForDay(list, day)
    expect(shown.map((x) => [x.reminder.id, x.when, x.daysLeft])).toEqual([
      ['late', 'late', -2],
      ['today9', 'today', 0],
      ['today-done', 'today', 0],
      ['soon', 'soon', 2],
    ])
    expect(pendingCount(shown)).toBe(2) // late + today9
  })

  it('becomes a calendar event: all day, or 30 minutes at its time; ✓ when done', () => {
    const [a, b] = reminderEvents([r({ id: 'a', text: 'Rent' }), r({ id: 'b', text: 'Bank', time: '23:45', done_at: 'x' })], '#f59e0b')
    expect(a).toMatchObject({ id: 'reminder:a', title: '🔔 Rent', start_time: null, end_time: null, kind: 'other', color: '#f59e0b' })
    expect(b).toMatchObject({ title: '✓ Bank', start_time: '23:45', end_time: '23:59' })
    expect(reminderIdOfEvent('reminder:a')).toBe('a')
    expect(reminderIdOfEvent('exam:1')).toBeNull()
  })

  it('takes no time: free time ignores reminders', () => {
    const events = reminderEvents([r({ time: '10:00' })], '#f59e0b')
    expect(busyOn(calendarItems(events, [], '2026-12-02', '2026-12-02'), '2026-12-02')).toEqual([])
  })
})
