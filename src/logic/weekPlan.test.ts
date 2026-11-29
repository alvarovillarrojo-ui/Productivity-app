import { describe, expect, it } from 'vitest'
import type { FocusSession, Task } from '../data/types'
import { defaultPlanTarget, leftOpen, moveToWeek, needsPlanning, planWeeks, reviewOf, weekFocus } from './weekPlan'

// 12 weeks from Monday 2026-09-07: week 12 is 23–29 Nov 2026.
const cycle = { start_date: '2026-09-07', length_weeks: 12 }

const task = (over: Partial<Task>): Task => ({
  id: Math.random().toString(), cycle_id: 'c', week_number: 3, title: '', tactic_id: null, planned_date: null,
  planned_hours: null, actual_hours: null, status: 'todo', miss_reason: null, notes: '', created_at: '', updated_at: '', ...over,
})

describe('weekly planner', () => {
  it('reviews this week and plans the next one (none after the last week)', () => {
    expect(planWeeks(cycle, '2026-10-04')).toEqual({ review: 4, plan: 5 }) // Sunday of week 4
    expect(planWeeks(cycle, '2026-11-29')).toEqual({ review: 12, plan: null })
    expect(planWeeks(cycle, '2026-09-06')).toEqual({ review: null, plan: 1 }) // the day before it starts
  })

  it('during the week: adjusts this week, looking back on the last one', () => {
    expect(planWeeks(cycle, '2026-10-07', 'this')).toEqual({ review: 4, plan: 5 }) // Wednesday of week 5
    expect(planWeeks(cycle, '2026-09-08', 'this')).toEqual({ review: null, plan: 1 })
    expect(planWeeks(cycle, '2026-11-29', 'this')).toEqual({ review: 11, plan: 12 })
    expect(defaultPlanTarget('2026-10-07')).toBe('this') // Wednesday
    expect(defaultPlanTarget('2026-10-03')).toBe('next') // Saturday
    expect(defaultPlanTarget('2026-10-04')).toBe('next') // Sunday
  })

  it('moves only open tasks, not the plan blocks, and places them again', () => {
    const open = task({ title: 'Open' })
    const list = [open, task({ status: 'done' }), task({ kind: 'block' }), task({ status: 'missed' })]
    expect(leftOpen(list, [])).toEqual([open])
    expect(moveToWeek(5)).toEqual({ week_number: 5, planned_date: null, start_time: null, block_id: null })
  })

  it('counts the pomodoros of the week', () => {
    const s = (date: string, minutes: number, completed = true) => ({ id: date + minutes, task_id: null, task_title: '', date, started_at: '', minutes, completed }) as FocusSession
    expect(weekFocus([s('2026-09-28', 25), s('2026-10-04', 10, false), s('2026-10-05', 25)], cycle, 4)).toEqual({ pomodoros: 1, minutes: 35 })
  })

  it('reminds you at the weekend until next week is planned', () => {
    expect(needsPlanning(cycle, '2026-10-03')).toBe(true) // Saturday
    expect(needsPlanning(cycle, '2026-10-01')).toBe(false) // Thursday
    expect(needsPlanning({ ...cycle, week_reviews: { '5': { note: '', planned_at: '2026-10-04T18:00:00Z' } } }, '2026-10-04')).toBe(false)
    expect(needsPlanning(cycle, '2026-11-29')).toBe(false) // the cycle ends: nothing to plan
    expect(reviewOf({}, 3)).toEqual({ note: '', planned_at: null })
  })
})
