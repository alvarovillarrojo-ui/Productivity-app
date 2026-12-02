// Reminders: short notes for a day ("pay the rent", "call the bank"), made on
// Home and shown in Day → Opening/Closing, on Home and in the calendar.
// Pure functions, all tested.
//
//   - A reminder has a day, an optional time and "show it N days before".
//   - On a given day you see: the ones for that day (also when done, ticked),
//     the ones from earlier days not done yet (late), and the upcoming ones
//     whose "days before" window has started.
//   - In the calendar each reminder is an event "🔔 …" on its day (all day,
//     or 30 minutes at its time); a done one shows "✓ …".
import type { CalendarEvent, ISODate, Reminder } from '../data/types'
import { fromMinutes, toMinutes } from './calendar'
import { daysBetween } from './weeks'

export const REMINDER_EVENT_PREFIX = 'reminder:'
/** The reminder id of a calendar event made from a reminder, or null. */
export const reminderIdOfEvent = (eventId: string): string | null =>
  eventId.startsWith(REMINDER_EVENT_PREFIX) ? eventId.slice(REMINDER_EVENT_PREFIX.length) : null

/** "Show it … days before" choices. */
export const DAYS_BEFORE_CHOICES = [0, 1, 2, 3, 7] as const

export interface DayReminder {
  reminder: Reminder
  /** late = an earlier day, not done; today; soon = coming up (within its "days before"). */
  when: 'late' | 'today' | 'soon'
  /** Days from `day` to the reminder's date (negative = late). */
  daysLeft: number
}

/** The reminders to see on `day`: late first, then today's (by time), then the coming ones (soonest first). */
export function remindersForDay(reminders: Reminder[], day: ISODate): DayReminder[] {
  const out: DayReminder[] = []
  for (const r of reminders) {
    const daysLeft = daysBetween(day, r.date)
    if (daysLeft === 0) out.push({ reminder: r, when: 'today', daysLeft })
    else if (daysLeft < 0 && !r.done_at) out.push({ reminder: r, when: 'late', daysLeft })
    else if (daysLeft > 0 && daysLeft <= r.days_before && !r.done_at) out.push({ reminder: r, when: 'soon', daysLeft })
  }
  const rank = { late: 0, today: 1, soon: 2 }
  return out.sort(
    (a, b) =>
      rank[a.when] - rank[b.when] ||
      a.daysLeft - b.daysLeft ||
      (a.reminder.time ?? '99').localeCompare(b.reminder.time ?? '99') ||
      a.reminder.created_at.localeCompare(b.reminder.created_at),
  )
}

/** How many reminders still need you on `day` (late + today's not done). */
export const pendingCount = (list: DayReminder[]): number => list.filter((x) => x.when !== 'soon' && !x.reminder.done_at).length

/** Each reminder as a calendar event on its day: all day, or 30 minutes at its time. */
export function reminderEvents(reminders: Reminder[], color: string): CalendarEvent[] {
  return reminders.map((r) => {
    const end = r.time ? fromMinutes(Math.min(toMinutes(r.time) + 30, 23 * 60 + 59)) : null
    return {
      id: REMINDER_EVENT_PREFIX + r.id,
      title: `${r.done_at ? '✓' : '🔔'} ${r.text}`,
      date: r.date,
      start_time: r.time,
      end_time: end,
      repeat_weekly: false,
      repeat_until: null,
      notes: '',
      kind: 'other' as const,
      color,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }
  })
}
