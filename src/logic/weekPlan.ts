// The Sunday weekly planner (Day → Week). Pure functions, all tested.
//
//   - Which weeks: the week that is ending is REVIEWED, the next one is
//     PLANNED (none after the cycle's last week).
//   - Tasks left open at the end of the week (not the plan's blocks, which
//     are marked in the closing) can be moved to next week: they lose their
//     day, time and block, so you place them again.
//   - The week's summary: execution, why tasks failed, study hours, focus.
import type { Cycle, FocusSession, ISODate, Tactic, Task, WeekReview } from '../data/types'
import { isBlock } from './taskActions'
import { defaultWeek, weekEnd, weekNumberOf, weekStart, weekday } from './weeks'

export interface PlanWeeks {
  /** The week to look back on (null = none yet). */
  review: number | null
  /** The week to prepare or adjust, or null after the cycle's last week. */
  plan: number | null
}

/** Plan next week (on Sundays) or adjust this one (day by day). */
export type PlanTarget = 'this' | 'next'

/** Which week the planner opens on: next week at the weekend, this week on weekdays. */
export const defaultPlanTarget = (today: ISODate): PlanTarget => (weekday(today) >= 6 ? 'next' : 'this')

/**
 * The week to review and the week to plan:
 *   - next: review this week, plan next week (none after the last week);
 *   - this: adjust this week, looking back on last week (none in week 1).
 * Before the cycle starts there is nothing to review: week 1 is planned.
 */
export function planWeeks(cycle: Pick<Cycle, 'start_date' | 'length_weeks'>, today: ISODate, target: PlanTarget = 'next'): PlanWeeks {
  if (weekNumberOf(cycle, today) < 1) return { review: null, plan: 1 }
  const current = defaultWeek(cycle, today)
  if (target === 'this') return { review: current > 1 ? current - 1 : null, plan: current }
  return { review: current, plan: current < cycle.length_weeks ? current + 1 : null }
}

/** Tasks of the week still to do (the plan's blocks are not moved). */
export function leftOpen(weekTasks: Task[], tactics: Tactic[]): Task[] {
  return weekTasks.filter((t) => t.status === 'todo' && !isBlock(t, tactics))
}

/** What changes when a task is moved to another week: it is placed again there. */
export function moveToWeek(week: number): Pick<Task, 'week_number' | 'planned_date' | 'start_time' | 'block_id'> {
  return { week_number: week, planned_date: null, start_time: null, block_id: null }
}

/** Pomodoros of a week: how many full ones, and the minutes of all of them. */
export function weekFocus(sessions: FocusSession[], cycle: Pick<Cycle, 'start_date' | 'length_weeks'>, week: number): { pomodoros: number; minutes: number } {
  const from = weekStart(cycle, week)
  const to = weekEnd(cycle, week)
  const mine = sessions.filter((s) => s.date >= from && s.date <= to)
  return { pomodoros: mine.filter((s) => s.completed).length, minutes: mine.reduce((sum, s) => sum + s.minutes, 0) }
}

/** The saved review of a week (empty if none yet). */
export function reviewOf(cycle: Pick<Cycle, 'week_reviews'>, week: number): WeekReview {
  return cycle.week_reviews?.[String(week)] ?? { note: '', planned_at: null }
}

/**
 * Show the "plan your week" reminder on Home: on Saturdays and Sundays, while
 * next week (or week 1, before the cycle) is not planned yet.
 */
export function needsPlanning(cycle: Pick<Cycle, 'start_date' | 'length_weeks' | 'week_reviews'>, today: ISODate): boolean {
  const { plan } = planWeeks(cycle, today)
  if (plan === null || weekday(today) < 6) return false
  return !reviewOf(cycle, plan).planned_at
}
