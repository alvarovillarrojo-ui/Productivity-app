import { describe, expect, it } from 'vitest'
import type { Routine, Tactic, Task, TaskStatus } from '../data/types'
import { attachableTasks, blocksForTask, byPriority, byWhen, isBlock, planRecurring, planRoutines, routineKey, tasksInBlock, subjectIdsOf, openToPass, passedCopy, weeksToPrepare, routineDateInWeek, renamedBlockTitle, withoutNumber, subjectsPatch, ownSubjects, subjectItemsOf, subjectItemsPatch, applyTacticPlan } from './taskActions'

const tactic = (id: string, name: string, freq: number | null, active = true): Tactic => ({
  id,
  goal_id: 'g',
  name,
  description: '',
  active,
  weekly_frequency: freq,
  sort_order: 0,
})

let n = 0
const task = (opts: Partial<Task> & { status?: TaskStatus }): Task => ({
  id: `t${++n}`,
  cycle_id: 'c',
  week_number: 1,
  title: 'x',
  tactic_id: null,
  planned_date: null,
  planned_hours: null,
  actual_hours: null,
  status: 'todo',
  miss_reason: null,
  notes: '',
  created_at: '',
  updated_at: '',
  ...opts,
})

describe('automatic recurring tasks', () => {
  const tactics = [
    tactic('run', 'Run', 3),
    tactic('read', 'Read', 1),
    tactic('free', 'Free tactic', null),
    tactic('old', 'Old tactic', 2, false),
  ]

  it('creates frequency × tasks for active tactics with a frequency', () => {
    const { tasks, generated } = planRecurring('c', 2, tactics, [], {})
    expect(tasks.map((t) => t.title)).toEqual(['Run', 'Run', 'Run', 'Read'])
    expect(tasks.every((t) => t.week_number === 2 && t.cycle_id === 'c')).toBe(true)
    expect(generated).toEqual({ '2|run': 3, '2|read': 1 })
  })

  it('the first time, counts the BLOCKS already there (no duplicates), not the tasks', () => {
    const existing = [
      task({ tactic_id: 'run', title: 'My own run', status: 'done', kind: 'block' }),
      task({ tactic_id: 'run', title: 'Buy shoes', kind: 'todo' }),
    ]
    const { tasks } = planRecurring('c', 1, [tactic('run', 'Run', 3)], existing, {})
    expect(tasks.map((t) => t.title)).toEqual(['Run', 'Run'])
  })

  it('does not create deleted tasks again', () => {
    // Created 3 before; the user deleted two of them since.
    const left = [task({ tactic_id: 'run', title: 'Run', kind: 'block' })]
    expect(planRecurring('c', 1, [tactic('run', 'Run', 3)], left, { '1|run': 3 }).tasks).toEqual([])
  })

  it('running twice creates nothing the second time', () => {
    const first = planRecurring('c', 1, tactics, [], {})
    const asTasks = first.tasks.map((t) => task({ tactic_id: t.tactic_id, title: t.title, kind: 'block' }))
    const second = planRecurring('c', 1, tactics, asTasks, first.generated)
    expect(second.tasks).toEqual([])
    expect(second.generated).toEqual(first.generated)
  })

  it('raising the frequency adds only the extra blocks', () => {
    const up = planRecurring('c', 1, [tactic('run', 'Run', 4)], [], { '1|run': 3 })
    expect(up.tasks.map((t) => t.title)).toEqual(['Run'])
    expect(up.generated['1|run']).toBe(4)
  })

  it('lowering it removes only extra blocks that are still unused', () => {
    const today = '2026-11-11'
    const dates = { weekStart: '2026-11-09', today }
    const used = task({ tactic_id: 'run', title: 'Run', kind: 'block', status: 'done', planned_date: '2026-11-09' })
    const renamed = task({ tactic_id: 'run', title: 'Run hills', kind: 'block' })
    const dated = task({ tactic_id: 'run', title: 'Run', kind: 'block', planned_date: '2026-11-13' })
    const undated = task({ tactic_id: 'run', title: 'Run', kind: 'block' })
    const week = [used, renamed, dated, undated]
    const down = planRecurring('c', 1, [tactic('run', 'Run', 2)], week, { '1|run': 4 }, dates, () => true)
    expect(down.remove).toEqual([undated.id, dated.id])
    expect(down.generated['1|run']).toBe(2)
    expect(down.tasks).toEqual([])
    // With time logged on them (unused says no), nothing goes.
    expect(planRecurring('c', 1, [tactic('run', 'Run', 2)], week, { '1|run': 4 }, dates, () => false).remove).toEqual([])
  })

  it('switching a tactic off removes its unused blocks', () => {
    const b = task({ tactic_id: 'run', title: 'Run', kind: 'block' })
    const off = planRecurring('c', 1, [tactic('run', 'Run', 2, false)], [b], { '1|run': 2 }, { weekStart: '2026-11-09', today: '2026-11-09' }, () => true)
    expect(off.remove).toEqual([b.id])
    expect(off.generated['1|run']).toBe(0)
  })

  it('weeks are independent', () => {
    const { tasks } = planRecurring('c', 2, [tactic('read', 'Read', 1)], [], { '1|read': 1 })
    expect(tasks.map((t) => t.title)).toEqual(['Read'])
  })
})

describe('which weeks to prepare', () => {
  // Cycle starts Monday 9 Nov 2026: week 1 = 9–15 Nov, week 2 = 16–22 Nov.
  const cycle = { start_date: '2026-11-09', length_weeks: 12 }
  it('the current week and the next one, any day', () => {
    expect(weeksToPrepare(cycle, '2026-11-09')).toEqual([1, 2]) // Monday
    expect(weeksToPrepare(cycle, '2026-11-13')).toEqual([1, 2]) // Friday
    expect(weeksToPrepare(cycle, '2026-11-15')).toEqual([1, 2]) // Sunday
  })
  it('week 1 from a week before the start; nothing earlier or after the end', () => {
    expect(weeksToPrepare(cycle, '2026-11-01')).toEqual([])
    expect(weeksToPrepare(cycle, '2026-11-02')).toEqual([1])
    expect(weeksToPrepare(cycle, '2027-01-31')).toEqual([12]) // last Sunday: no week 13
    expect(weeksToPrepare(cycle, '2027-02-01')).toEqual([])
  })
})

describe('passing open tasks on', () => {
  it('only open tasks; the copy keeps its details but not its day, time or block', () => {
    const week = [
      task({ title: 'A', status: 'todo', planned_date: '2026-11-18', start_time: '10:00', block_id: 'b', planned_hours: 2, tactic_id: 'run', priority: 'high', subject_id: 's', color: '#123456' }),
      task({ title: 'B', status: 'done' }),
      task({ title: 'C', status: 'missed' }),
      task({ title: 'D', status: 'todo' }),
    ]
    expect(openToPass(week).map((t) => t.title)).toEqual(['A', 'D'])
    expect(passedCopy(week[0], 2)).toMatchObject({ week_number: 2, planned_date: null, start_time: null, planned_hours: 2, tactic_id: 'run', priority: 'high', subject_id: 's', color: '#123456', status: 'todo', kind: 'todo' })
    expect(passedCopy(week[0], 2).block_id).toBeUndefined()
  })
})

describe('scheduled tactics', () => {
  // Week 2 of a cycle starting Mon 9 Nov 2026 → Mon 16 … Sun 22 Nov.
  const study: Tactic = { ...tactic('study', 'Study', 3), schedule_days: [5, 1, 3], schedule_time: '16:00', schedule_hours: 2 }
  const dates = (today: string) => ({ weekStart: '2026-11-16', today })

  it('puts task i on the i-th day (sorted), at the time and duration', () => {
    const { tasks } = planRecurring('c', 2, [study], [], {}, dates('2026-11-15'))
    expect(tasks.map((t) => [t.title, t.planned_date, t.start_time, t.planned_hours])).toEqual([
      ['Study', '2026-11-16', '16:00', 2],
      ['Study', '2026-11-18', '16:00', 2],
      ['Study', '2026-11-20', '16:00', 2],
    ])
  })

  it('skips days that have already passed (tactic added mid-week)', () => {
    const { tasks, generated } = planRecurring('c', 2, [study], [], {}, dates('2026-11-18'))
    expect(tasks.map((t) => t.planned_date)).toEqual(['2026-11-18', '2026-11-20'])
    expect(generated['2|study']).toBe(3) // the Monday one is not created later
  })

  it('a tactic without days keeps undated tasks', () => {
    const { tasks } = planRecurring('c', 2, [tactic('run', 'Run', 2)], [], {}, dates('2026-11-15'))
    expect(tasks.every((t) => t.planned_date === undefined)).toBe(true)
  })
})

describe('blocks vs tasks', () => {
  const run = tactic('run', 'Study block 09:00–11:00', 5)
  it('automatic items are blocks; older ones are recognised by their title', () => {
    expect(planRecurring('c', 1, [run], [], {}).tasks.every((t) => t.kind === 'block')).toBe(true)
    expect(isBlock(task({ tactic_id: 'run', title: 'Study block 09:00–11:00 (2/5)' }), [run])).toBe(true)
    expect(isBlock(task({ tactic_id: 'run', title: 'Study block 09:00–11:00' }), [run])).toBe(true)
    expect(isBlock(task({ tactic_id: 'run', title: 'Read chapter 3 of the book' }), [run])).toBe(false)
    expect(isBlock(task({ tactic_id: null, title: 'Buy shoes' }), [run])).toBe(false)
    // an explicit kind always wins
    expect(isBlock(task({ tactic_id: 'run', title: 'Study block 09:00–11:00', kind: 'todo' }), [run])).toBe(false)
  })
  it('passing open work to next week skips blocks', () => {
    const open = openToPass([task({ tactic_id: 'run', title: 'Study block 09:00–11:00 (3/5)' }), task({ tactic_id: 'run', title: 'Prepare slides' })], [run])
    expect(open.map((c) => c.title)).toEqual(['Prepare slides'])
  })
})

describe('tasks inside a block', () => {
  const study = tactic('st', 'Study', 3)
  const block = task({ id: 'b1', tactic_id: 'st', kind: 'block' })
  const other = task({ id: 'b2', tactic_id: 'st', kind: 'block' })
  it('offers open to-dos of the same week that are not in another block', () => {
    const free = task({ id: 'free', title: 'DCF exercise', kind: 'todo' })
    const mine = task({ id: 'mine', title: 'Read ch. 3', kind: 'todo', block_id: 'b1' })
    const inOther = task({ id: 'inOther', kind: 'todo', block_id: 'b2' })
    const orphan = task({ id: 'orphan', kind: 'todo', block_id: 'gone' })
    const done = task({ id: 'done', kind: 'todo', status: 'done' })
    const nextWeek = task({ id: 'next', kind: 'todo', week_number: 2 })
    const all = [block, other, free, mine, inOther, orphan, done, nextWeek]
    expect(attachableTasks(block, all, [study]).map((t) => t.id)).toEqual(['free', 'orphan'])
    expect(tasksInBlock('b1', all).map((t) => t.id)).toEqual(['mine'])
  })
})

describe('priority', () => {
  it('puts high first and low last, keeping the order otherwise (none = medium)', () => {
    const list = [
      task({ id: 'a', priority: 'low' }),
      task({ id: 'b' }),
      task({ id: 'c', priority: 'high' }),
      task({ id: 'd', priority: 'medium' }),
      task({ id: 'e', priority: 'high' }),
    ]
    expect(byPriority(list).map((t) => t.id)).toEqual(['c', 'e', 'b', 'd', 'a'])
  })
  it('offers the blocks of the same week, by day and time', () => {
    const study = tactic('st', 'Study', 3)
    const late = task({ id: 'late', tactic_id: 'st', kind: 'block', planned_date: '2026-01-07', start_time: '18:00' })
    const early = task({ id: 'early', tactic_id: 'st', kind: 'block', planned_date: '2026-01-07', start_time: '09:00' })
    const noDay = task({ id: 'noDay', tactic_id: 'st', kind: 'block' })
    const otherWeek = task({ id: 'ow', tactic_id: 'st', kind: 'block', week_number: 2 })
    const todo = task({ id: 'todo', kind: 'todo' })
    expect(blocksForTask(todo, [late, noDay, early, otherWeek, todo], [study]).map((t) => t.id)).toEqual(['early', 'late', 'noDay'])
  })
})

describe('tasks that repeat every week (plan)', () => {
  const routine = (over: Partial<Routine>): Routine => ({ id: 'r', title: 'Laundry', tactic_id: null, weekday: 7, start_time: '10:00', planned_hours: 1, active: true, created_at: '', ...over })
  const dates = { weekStart: '2026-11-23', today: '2026-11-25' } // Wednesday
  it('places it on its day, or leaves it without a day', () => {
    const r = planRoutines('c', 1, [routine({}), routine({ id: 'r2', title: 'Plan', weekday: null })], {}, dates)
    expect(r.tasks.map((x) => [x.title, x.planned_date, x.start_time])).toEqual([['Laundry', '2026-11-29', '10:00'], ['Plan', null, null]])
    expect(r.generated).toEqual({ [routineKey(1, 'r')]: 1, [routineKey(1, 'r2')]: 1 })
  })
  it('skips a day that has passed, paused routines and weeks already done', () => {
    const r = planRoutines('c', 1, [routine({ weekday: 1 }), routine({ id: 'p', active: false }), routine({ id: 'd' })], { [routineKey(1, 'd')]: 1 }, dates)
    expect(r.tasks).toEqual([])
    expect(r.generated[routineKey(1, 'r')]).toBe(0)
  })
})

describe('routines every 2 weeks / every month', () => {
  const base = { id: 'r', title: 'x', tactic_id: null, weekday: 3, start_time: null, planned_hours: null, active: true, created_at: '' }
  it('every 2 weeks: only the weeks counted from its first week', () => {
    const r = { ...base, every: '2weeks' as const, start_week: '2026-11-30' }
    expect(routineDateInWeek(r, '2026-11-30')).toBe('2026-12-02')
    expect(routineDateInWeek(r, '2026-12-07')).toBe('skip')
    expect(routineDateInWeek(r, '2026-12-14')).toBe('2026-12-16')
  })
  it('every month: the week that has its day (31 → last day of the month)', () => {
    const r = { ...base, weekday: null, every: 'month' as const, month_day: 31 }
    expect(routineDateInWeek(r, '2026-11-30')).toBe('2026-11-30')
    expect(routineDateInWeek(r, '2026-12-07')).toBe('skip')
    expect(routineDateInWeek(r, '2026-12-28')).toBe('2026-12-31')
  })
  it('every week, as before', () => {
    expect(routineDateInWeek(base, '2026-11-30')).toBe('2026-12-02')
    expect(routineDateInWeek({ ...base, weekday: null }, '2026-11-30')).toBeNull()
  })
})

describe('subjectIdsOf', () => {
  it('uses its own subject, else the subjects of the tasks inside (once each)', () => {
    expect(subjectIdsOf({ subject_id: 'fin' }, [{ subject_id: 'eco' }])).toEqual(['fin', 'eco'])
    expect(subjectIdsOf({ subject_id: 'fin', subject_ids: ['mkt', 'fin'] }, [{ subject_id: 'mkt' }])).toEqual(['fin', 'mkt'])
    expect(subjectIdsOf({ subject_id: null }, [{ subject_id: 'eco' }, { subject_id: null }, { subject_id: 'fin' }, { subject_id: 'eco' }])).toEqual(['eco', 'fin'])
    expect(subjectIdsOf({ subject_id: null })).toEqual([])
  })
})

describe('renamedBlockTitle', () => {
  it('renames plain and numbered block titles, keeps hand-written ones', () => {
    expect(renamedBlockTitle('Gym', 'Gym', 'Gimnasio')).toBe('Gimnasio')
    expect(renamedBlockTitle('Gym (2/3)', 'Gym', 'Gimnasio')).toBe('Gimnasio (2/3)')
    expect(renamedBlockTitle('Gym piernas', 'Gym', 'Gimnasio')).toBeNull()
    expect(renamedBlockTitle('Gym (extra)', 'Gym', 'Gimnasio')).toBeNull()
    expect(renamedBlockTitle('Gym', 'Gym', 'Gym')).toBeNull()
  })
})

describe('block subjects', () => {
  it('reads and saves several subjects, keeping the topic only if the first stays', () => {
    expect(ownSubjects({ subject_id: 'a', subject_ids: ['b', 'a', 'c'] })).toEqual(['a', 'b', 'c'])
    expect(ownSubjects({ subject_id: null })).toEqual([])
    const task = { subject_id: 'a', topic_id: 't1', exam_id: null }
    expect(subjectsPatch(task, ['a', 'b'])).toEqual({ subject_id: 'a', subject_ids: ['b'], subject_items: null, topic_id: 't1', exam_id: null })
    expect(subjectsPatch(task, ['b'])).toEqual({ subject_id: 'b', subject_ids: null, subject_items: null, topic_id: null, exam_id: null })
    expect(subjectsPatch(task, [])).toEqual({ subject_id: null, subject_ids: null, subject_items: null, topic_id: null, exam_id: null })
  })
})

describe('block subject items', () => {
  it('reads old blocks and keeps subject_id in sync with the first item', () => {
    expect(subjectItemsOf({ subject_id: 'a', subject_ids: ['b'], topic_id: 't', exam_id: null })).toEqual([
      { subject_id: 'a', topic_id: 't', exam_id: null },
      { subject_id: 'b' },
    ])
    const items = [{ subject_id: 'b', topic_id: 't2', note: 'ej 3' }, { subject_id: 'a', exam_id: 'e1' }]
    expect(subjectItemsPatch(items)).toEqual({ subject_items: items, subject_id: 'b', subject_ids: ['a'], topic_id: 't2', exam_id: null })
    expect(subjectItemsPatch([])).toEqual({ subject_items: null, subject_id: null, subject_ids: null, topic_id: null, exam_id: null })
  })
})

describe('blocks carry no number', () => {
  it('old titles lose their number', () => {
    expect(withoutNumber('Run (2/3)', 'Run')).toBe('Run')
    expect(withoutNumber('Run hills', 'Run')).toBeNull()
  })
})

describe('byWhen', () => {
  it('day, then time, then priority; no day or no time last', () => {
    const a = task({ title: 'a', planned_date: '2027-01-02', start_time: '16:00' })
    const b = task({ title: 'b', planned_date: '2027-01-02', start_time: '09:00' })
    const c = task({ title: 'c', planned_date: '2027-01-02', priority: 'high' })
    const d = task({ title: 'd', planned_date: '2027-01-02' })
    const e = task({ title: 'e', planned_date: '2027-01-01', start_time: '20:00' })
    const f = task({ title: 'f' })
    expect(byWhen([f, d, c, a, b, e]).map((x) => x.title)).toEqual(['e', 'b', 'a', 'c', 'd', 'f'])
  })
})

describe('apply a tactic’s changes to its blocks', () => {
  const dates = { weekStart: '2027-01-04', today: '2027-01-05' } // Monday, Tuesday
  const gym = (freq: number, extra: Partial<Tactic> = {}) => ({ ...tactic('gym', 'Gym', freq), ...extra })
  const block = (o: Partial<Task>) => task({ tactic_id: 'gym', title: 'Gym', kind: 'block', ...o })

  it('moves not-started blocks to the schedule and keeps started ones', () => {
    const g = gym(2, { schedule_days: [3, 5], schedule_time: '18:00', schedule_hours: 1.5 })
    const a = block({ planned_date: '2027-01-06', start_time: '09:00', created_at: '1' })
    const done = block({ planned_date: '2027-01-05', status: 'done', created_at: '2' })
    const r = applyTacticPlan('c', 1, g, [g], [a, done], dates)
    // One started block: only one more is needed, on Wednesday (Friday stays free for nothing).
    expect(r.update).toEqual([{ id: a.id, patch: { planned_date: '2027-01-06', start_time: '18:00', planned_hours: 1.5, end_date: null } }])
    expect(r.remove).toEqual([])
    expect(r.create).toEqual([])
  })

  it('removes extra ones and makes missing ones; a block with something inside stays', () => {
    const g = gym(1)
    const a = block({ created_at: '1' })
    const b = block({ created_at: '2' })
    const filled = block({ created_at: '3' })
    const inside = task({ block_id: filled.id })
    const r = applyTacticPlan('c', 1, g, [g], [a, b, filled, inside], dates)
    expect(r.remove).toEqual([a.id, b.id])
    const more = applyTacticPlan('c', 1, gym(3), [gym(3)], [a], dates)
    expect(more.create).toHaveLength(2)
    expect(more.create[0]).toMatchObject({ title: 'Gym', kind: 'block', tactic_id: 'gym' })
  })

  it('a tactic switched off keeps only started blocks; pomodoros count as started', () => {
    const g = gym(2, { active: false })
    const a = block({ created_at: '1' })
    const worked = block({ created_at: '2' })
    const r = applyTacticPlan('c', 1, g, [g], [a, worked], dates, (t) => t.id === worked.id)
    expect(r.remove).toEqual([a.id])
  })
})
