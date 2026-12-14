import { describe, expect, it } from 'vitest'
import type { CalendarEvent, Exam, Project, Subject } from '../data/types'
import { DEFAULT_UPCOMING_FILTER, filterUpcoming, savedTypes, upcomingItems, UPCOMING_TYPES } from './upcoming'

const subject = (id: string, archived = false): Subject => ({ id, name: id, color: null, info: '', weekly_hours_target: null, archived, sort_order: 0, created_at: '', updated_at: '' })
const exam = (over: Partial<Exam>): Exam => ({
  id: 'e', subject_id: 'fin', kind: 'final', title: '', date: '2026-12-20', start_time: null, weight: null, grade: null, notes: '', created_at: '', updated_at: '', ...over,
})
const project = (over: Partial<Project>): Project => ({
  id: 'p', name: 'P', notes: '', status: 'active', deadline: null, subject_id: null, exam_id: null, tactic_id: null, manual_progress: null, sort_order: 0, created_at: '', updated_at: '', ...over,
})
const event = (over: Partial<CalendarEvent>): CalendarEvent => ({
  id: 'ev', title: 'Visa', date: '2026-12-05', start_time: null, end_time: null, repeat_weekly: false, repeat_until: null, notes: '', kind: 'deadline', created_at: '', updated_at: '', ...over,
})

const today = '2026-12-01'
const sources = {
  subjects: [subject('fin'), subject('mkt'), subject('old', true)],
  exams: [
    exam({ id: 'final', date: '2026-12-20' }),
    exam({ id: 'group', subject_id: 'mkt', kind: 'group', date: '2026-12-15', deliverables: [{ id: 'd', title: 'Talk', date: '2026-12-03', start_time: '10:00' }] }),
    exam({ id: 'past', date: '2026-11-20' }),
    exam({ id: 'archived', subject_id: 'old', date: '2026-12-02' }),
  ],
  projects: [
    project({ id: 'move', deadline: '2026-12-10', tactic_id: 't1' }),
    project({ id: 'valuation', deadline: '2027-02-01', subject_id: 'mkt', exam_id: 'group', tactic_id: 't2' }),
    project({ id: 'done', deadline: '2026-12-04', status: 'done' }),
  ],
  events: [event({ id: 'visa' }), event({ id: 'class', kind: 'class', date: '2026-12-02' })],
  tacticGoal: new Map([
    ['t1', 'g1'],
    ['t2', 'g2'],
  ]),
}

describe('what is coming', () => {
  const all = upcomingItems(sources, today)
  it('lists exams, each date of a work, open projects and deadline events, nearest first', () => {
    expect(all.map((x) => [x.type, x.date, x.daysLeft])).toEqual([
      ['work', '2026-12-03', 2],
      ['deadline', '2026-12-05', 4],
      ['project', '2026-12-10', 9],
      ['work', '2026-12-15', 14],
      ['exam', '2026-12-20', 19],
      ['project', '2027-02-01', 62],
    ])
  })
  it('quizzes are their own type; old saved filters that showed exams also show quizzes', () => {
    expect(savedTypes(null)).toEqual([...UPCOMING_TYPES])
    expect(savedTypes({ types: ['exam', 'work'] })).toEqual(['exam', 'quiz', 'work'])
    expect(savedTypes({ types: ['exam', 'work'], v: 1 })).toEqual(['exam', 'work'])
    expect(savedTypes({ types: ['work'] })).toEqual(['work'])
  })
  it('filters by range, type, subject and goal', () => {
    const f = DEFAULT_UPCOMING_FILTER
    expect(filterUpcoming(all, { ...f, range: 7 }).map((x) => x.date)).toEqual(['2026-12-03', '2026-12-05'])
    expect(filterUpcoming(all, { ...f, range: null, types: ['exam', 'project'] }).map((x) => x.type)).toEqual(['project', 'exam', 'project'])
    expect(filterUpcoming(all, { ...f, range: null, subjectId: 'mkt' }).map((x) => x.key)).toEqual(['exam:group:d', 'exam:group:', 'project:valuation'])
    // Goal 2: the project linked to it, and the group work that project is for.
    expect(filterUpcoming(all, { ...f, range: null, goalId: 'g2' }).map((x) => x.key)).toEqual(['exam:group:d', 'exam:group:', 'project:valuation'])
    expect(filterUpcoming(all, { ...f, range: null, goalId: 'g1' }).map((x) => x.key)).toEqual(['project:move'])
  })
})
