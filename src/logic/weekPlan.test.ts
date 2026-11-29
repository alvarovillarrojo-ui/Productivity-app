import { describe, expect, it } from 'vitest'
import type { FocusSession, Task } from '../data/types'
import { busyOfDay, defaultPlanTarget, freeByDay, leftOpen, looseTasks, moveToWeek, needsPlanning, placedBlocks, planWeeks, reviewOf, suggestTime, unplacedBlocks, weekFocus } from './weekPlan'

// 12 weeks from Monday 2026-09-07: week 12 is 23–29 Nov 2026.
const cycle = { start_date: '2026-09-07', length_weeks: 12 }

const task = (over: Partial<Task>): Task => ({
  id: Math.random().toString(), cycle_id: 'c', week_number: 3, title: '', tactic_id: null, planned_date: null,
  planned_hours: null, actual_hours: null, status: 'todo', miss_reason: null, notes: '', created_at: '', updated_at: '', ...over,
})

describe('planning steps', () => {
  it('splits the week: blocks to place, placed blocks, loose tasks', () => {
    const a = task({ id: 'a', kind: 'block' }) // no day
    const b = task({ id: 'b', kind: 'block', planned_date: '2026-10-07' }) // day, no time
    const c = task({ id: 'c', kind: 'block', planned_date: '2026-10-06', start_time: '16:00' })
    const d = task({ id: 'd', kind: 'block', planned_date: '2026-10-06', start_time: '09:00', status: 'done' })
    const inC = task({ id: 'in', block_id: 'c' })
    const loose = task({ id: 'loose' })
    const done = task({ id: 'done', status: 'done' })
    const week = [a, b, c, d, inC, loose, done]
    expect(unplacedBlocks(week, []).map((x) => x.id)).toEqual(['a', 'b'])
    expect(placedBlocks(week, []).map((x) => x.id)).toEqual(['d', 'c'])
    expect(looseTasks(week, []).map((x) => x.id)).toEqual(['loose'])
  })

  it('free time per day and the time to suggest for a block', () => {
    const H = 60
    const window = { start: 8 * H, end: 22 * H }
    const block = task({ id: 'blk', kind: 'block', planned_date: '2026-10-06', start_time: '09:00', planned_hours: 2 })
    const inside = task({ id: 'in', block_id: 'blk', planned_date: '2026-10-06', start_time: '09:30', planned_hours: 1 })
    const tasks = [block, inside]
    expect(busyOfDay([], tasks, '2026-10-06')).toEqual([{ start: 9 * H, end: 11 * H }]) // the task inside isn't counted twice
    expect(freeByDay([], tasks, ['2026-10-06', '2026-10-07'], window)).toEqual(new Map([['2026-10-06', 12 * H], ['2026-10-07', 14 * H]]))
    // 08:00–09:00 is too short for 2 h, so 11:00
    expect(suggestTime([{ start: 9 * H, end: 11 * H }], window, 2 * H)).toBe('11:00')
    expect(suggestTime([], window, H)).toBe('08:00')
    // nothing long enough: the longest gap
    expect(suggestTime([{ start: 8.5 * H, end: 21 * H }], window, 3 * H)).toBe('21:00')
  })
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
