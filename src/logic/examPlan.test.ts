import { describe, expect, it } from 'vitest'
import type { Exam, ExamPeriod, Subject, Topic } from '../data/types'
import type { Execution } from './metrics'
import {
  byRisk, examPlan, examTopics, firstShort, keepPhases, marginFactor, openWeakPoints, phaseExpected, phaseProgress, phaseShares, plannedHours, plannedHoursOn, topicEstimate,
  readyDate, studyBlocksPlanned, studyBlocksToCreate, topicDone, topicHoursLeft, topicStatus, weekSplit,
} from './examPlan'

const P = (id: string, weight: number | null = null) => ({ id, name: id, weight })
const subject = (over: Partial<Subject> = {}): Subject => ({
  id: 's', name: 'Fin', color: null, info: '', weekly_hours_target: null, archived: false, sort_order: 0, created_at: '', updated_at: '',
  phases: [P('a'), P('b'), P('c')], ...over,
})
const topic = (over: Partial<Topic> = {}): Topic => ({
  id: 't', subject_id: 's', name: 'T', status: 'todo', difficult: false, notes: '', sort_order: 0, ...over,
})
const exam = (over: Partial<Exam> = {}): Exam => ({
  id: 'e', subject_id: 's', kind: 'final', title: 'Final', date: '2027-01-20', start_time: null, weight: null, grade: null,
  notes: '', created_at: '', updated_at: '', ...over,
})
const period = (over: Partial<ExamPeriod> = {}): ExamPeriod => ({ start: null, weekday_hours: 6, weekend_hours: 6, exceptions: {}, margin: null, ...over })
const ex = (done: number, counted: number): Execution => ({ done, partial: 0, missed: counted - done, overdue: 0, upcoming: 0, counted, pct: counted ? done / counted : null })

describe('phases', () => {
  it('without weights, all phases weigh the same', () => {
    const s = phaseShares([P('a'), P('b'), P('c'), P('d')])
    expect([...s.values()]).toEqual([0.25, 0.25, 0.25, 0.25])
  })
  it('with weights; phases without one share what is left', () => {
    const s = phaseShares([P('a', 50), P('b'), P('c')])
    expect([s.get('a'), s.get('b'), s.get('c')]).toEqual([0.5, 0.25, 0.25])
    const t = phaseShares([P('a', 30), P('b', 30)]) // don't add up to 100: scaled
    expect(t.get('a')).toBe(0.5)
  })
  it('progress = weights of the phases done; a deleted phase is ignored; a new one lowers it', () => {
    const phases = [P('a', 50), P('b', 25), P('c', 25)]
    expect(topicDone(topic({ phases_done: ['a', 'gone'] }), phases)).toBe(0.5)
    expect(topicDone(topic({ phases_done: ['a', 'b', 'c'] }), [...phases, P('d', 100)])).toBe(0.5)
  })
  it('status comes from the phases; without phases, the one set by hand', () => {
    const phases = [P('a'), P('b')]
    expect(topicStatus(topic({ status: 'mastered' }), phases)).toBe('todo')
    expect(topicStatus(topic({ phases_done: ['a'] }), phases)).toBe('progress')
    expect(topicStatus(topic({ phases_done: ['a', 'b'] }), phases)).toBe('mastered')
    expect(topicStatus(topic({ status: 'progress' }), [])).toBe('progress')
    expect(topicDone(topic({ status: 'mastered' }), [])).toBe(1)
  })
  it('hours left = estimate × what is not done; no estimate → null', () => {
    expect(topicHoursLeft(topic({ estimated_hours: 9, phases_done: ['a'] }), [P('a'), P('b'), P('c')])).toBe(6)
    expect(topicHoursLeft(topic(), [P('a')])).toBeNull()
  })
  it('hours per phase: given ones override the share of the estimate, the rest keep it', () => {
    const phases = [P('a'), P('b'), P('c')]
    const t = topic({ estimated_hours: 9, phase_hours: { a: 5 } })
    expect([...phaseExpected(t, phases).values()]).toEqual([5, 3, 3])
    expect(topicEstimate(t, phases)).toBe(11)
    expect(topicEstimate(topic({ phase_hours: { a: 2, b: 1 } }), phases)).toBe(3) // no estimate: only the phases given
    expect(topicEstimate(topic({ estimated_hours: 4 }), phases)).toBe(4)
    expect(topicEstimate(topic({ phase_hours: { gone: 9 } }), phases)).toBeNull() // a deleted phase doesn't count
  })
  it('with hours per phase, hours left = the phases not ticked', () => {
    const phases = [P('a'), P('b'), P('c')]
    expect(topicHoursLeft(topic({ phase_hours: { a: 4, b: 2, c: 1 }, phases_done: ['a'] }), phases)).toBe(3)
    expect(topicHoursLeft(topic({ phase_hours: { a: 4, b: 2, c: 1 }, phases_done: ['a', 'b', 'c'] }), phases)).toBe(0)
  })
  it('forgets the ticks, hours and notes of deleted phases', () => {
    const kept = keepPhases(topic({ phases_done: ['a', 'x'], phases_half: ['x'], phase_hours: { a: 1, x: 2 }, phase_notes: { x: 'old', a: 'keep' } }), new Set(['a']))
    expect(kept).toEqual({ phases_done: ['a'], phases_half: [], phase_hours: { a: 1 }, phase_notes: { a: 'keep' } })
  })
  it('"how am I doing" by phase: expected, done (ticked) and topics', () => {
    const phases = [P('a'), P('b')]
    const r = phaseProgress(
      [
        topic({ id: '1', phase_hours: { a: 4, b: 2 }, phases_done: ['a'] }),
        topic({ id: '2', estimated_hours: 6, phases_done: ['a', 'b'] }),
        topic({ id: '3' }), // nothing known
      ],
      phases,
    )
    expect(r.rows.map((x) => [x.phase.id, x.expected, x.done, x.topicsDone, x.missing])).toEqual([
      ['a', 7, 7, 2, 1],
      ['b', 5, 3, 1, 1],
    ])
    expect([r.expected, r.done, r.missing]).toEqual([12, 10, 1])
  })
  it('counts open weak points', () => {
    expect(openWeakPoints(topic({ weak_points: [{ id: '1', text: 'x', created_at: '', resolved: false }, { id: '2', text: 'y', created_at: '', resolved: true }] }))).toBe(1)
    expect(openWeakPoints(topic())).toBe(0)
  })
})

describe('exams and hours', () => {
  it('an exam covers its topics, or all of its subject', () => {
    const topics = [topic({ id: 'x' }), topic({ id: 'y' }), topic({ id: 'z', subject_id: 'other' })]
    expect(examTopics(exam(), topics).map((t) => t.id)).toEqual(['x', 'y'])
    expect(examTopics(exam({ topic_ids: ['y'] }), topics).map((t) => t.id)).toEqual(['y'])
  })
  it('ready date: 3 days before by default', () => {
    expect(readyDate(exam())).toBe('2027-01-17')
    expect(readyDate(exam({ ready_days_before: 0 }))).toBe('2027-01-20')
  })
  it('hours per day: weekday, weekend, exceptions, nothing before the start', () => {
    const p = period({ weekday_hours: 6, weekend_hours: 3, exceptions: { '2026-12-24': 0 }, start: '2026-12-21' })
    expect(plannedHoursOn('2026-12-20', p)).toBe(0) // before the start
    expect(plannedHoursOn('2026-12-23', p)).toBe(6) // Wednesday
    expect(plannedHoursOn('2026-12-24', p)).toBe(0) // exception
    expect(plannedHoursOn('2026-12-26', p)).toBe(3) // Saturday
    expect(plannedHours('2026-12-21', '2026-12-28', p)).toBe(6 * 4 + 0 + 3 + 3)
  })
  it('margin: last 4 weeks of execution, kept between 50 % and 95 %; by hand; no data', () => {
    expect(marginFactor({ margin: null }, [ex(10, 10), ex(6, 10), ex(7, 10), ex(7, 10), ex(7, 10)]).factor).toBeCloseTo(0.675)
    expect(marginFactor({ margin: null }, [ex(1, 10)])).toMatchObject({ factor: 0.5, source: 'execution', execution: 0.1 })
    expect(marginFactor({ margin: null }, [ex(10, 10)]).factor).toBe(0.95)
    expect(marginFactor({ margin: 0.7 }, [ex(10, 10)])).toMatchObject({ factor: 0.7, source: 'manual' })
    expect(marginFactor({ margin: null }, [ex(0, 0)])).toMatchObject({ factor: 0.8, source: 'fallback' })
  })
})

describe('examPlan (traffic light, earliest ready date first)', () => {
  const today = '2027-01-04' // Monday
  const s = subject({ phases: [P('a'), P('b')] })
  it('green, amber and red with running totals; a shared topic counts once', () => {
    const topics = [
      topic({ id: 'shared', estimated_hours: 10 }),
      topic({ id: 'early', estimated_hours: 10 }),
      topic({ id: 'late', estimated_hours: 40 }),
    ]
    const exams = [
      exam({ id: 'e1', date: '2027-01-08', ready_days_before: 0, topic_ids: ['shared', 'early'] }), // 4 days × 6 h = 24 h
      exam({ id: 'e2', date: '2027-01-12', ready_days_before: 0, topic_ids: ['shared', 'late'] }), // 8 days = 48 h
    ]
    const rows = examPlan({ exams, subjects: [s], topics, period: period(), factor: 1, today })
    expect(rows.map((r) => [r.exam.id, r.hoursLeft, r.available, r.cumLeft, r.light])).toEqual([
      ['e1', 20, 24, 20, 'green'], // 24/20 = 1.2
      ['e2', 40, 48, 60, 'red'], // "shared" not counted again
    ])
    expect(firstShort(rows)).toMatchObject({ short: 12 })
    expect(byRisk(rows)[0].exam.id).toBe('e2')
  })
  it('amber between 100 % and 115 %; the margin lowers what is available', () => {
    const rows = examPlan({ exams: [exam({ date: '2027-01-08', ready_days_before: 0 })], subjects: [s], topics: [topic({ estimated_hours: 22 })], period: period(), factor: 1, today })
    expect(rows[0].light).toBe('amber')
    const less = examPlan({ exams: [exam({ date: '2027-01-08', ready_days_before: 0 })], subjects: [s], topics: [topic({ estimated_hours: 22 })], period: period(), factor: 0.5, today })
    expect(less[0]).toMatchObject({ available: 12, light: 'red', short: 10 })
  })
  it('without estimates: nothing to count, amber while topics are missing one', () => {
    const rows = examPlan({ exams: [exam()], subjects: [s], topics: [topic()], period: period(), factor: 1, today })
    expect(rows[0]).toMatchObject({ hoursLeft: 0, missingEstimates: 1, light: 'amber' })
    const done = examPlan({ exams: [exam()], subjects: [s], topics: [topic({ phases_done: ['a', 'b'] })], period: period(), factor: 1, today })
    expect(done[0].light).toBe('done')
  })
  it('an exam with no topics yet is not done: amber, so you add them', () => {
    const rows = examPlan({ exams: [exam()], subjects: [s], topics: [], period: period(), factor: 1, today })
    expect(rows[0]).toMatchObject({ noTopics: true, hoursLeft: 0, light: 'amber' })
  })
  it('days at 0 h give no hours; an exam already passed is out of the count', () => {
    const p = period({ exceptions: { '2027-01-04': 0, '2027-01-05': 0, '2027-01-06': 0, '2027-01-07': 0 } })
    const rows = examPlan({
      exams: [exam({ id: 'old', date: '2027-01-02' }), exam({ id: 'e', date: '2027-01-08', ready_days_before: 0 })],
      subjects: [s], topics: [topic({ estimated_hours: 5 })], period: p, factor: 1, today,
    })
    expect(rows.map((r) => [r.exam.id, r.light, r.available])).toEqual([['old', 'past', 0], ['e', 'red', 0]])
  })
  it('assignments and projects are not exams to study for', () => {
    expect(examPlan({ exams: [exam({ kind: 'project' })], subjects: [s], topics: [], period: period(), factor: 1, today })).toEqual([])
  })
})

describe('weekSplit', () => {
  it('spreads each exam over its days and cuts to the week’s hours', () => {
    const s = subject({ phases: [] })
    const s2 = subject({ id: 's2', phases: [] })
    const topics = [topic({ estimated_hours: 12 }), topic({ id: 't2', subject_id: 's2', estimated_hours: 28 })]
    const exams = [
      exam({ date: '2027-01-07', ready_days_before: 0 }), // ready Thu: 3 days, all this week
      exam({ id: 'e2', subject_id: 's2', date: '2027-01-18', ready_days_before: 0 }), // 14 days, half this week
    ]
    const today = '2027-01-04'
    const rows = examPlan({ exams, subjects: [s, s2], topics, period: period(), factor: 1, today })
    const split = weekSplit(rows, '2027-01-04', '2027-01-10', period(), 1, today)
    expect(Object.fromEntries(split)).toEqual({ s: 12, s2: 14 })
    const tight = weekSplit(rows, '2027-01-04', '2027-01-10', period({ weekday_hours: 2, weekend_hours: 2 }), 1, today)
    expect([...tight.values()].reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(14)
  })
})

describe('study blocks for the planner', () => {
  it('counts the hours already in study blocks of the week', () => {
    const planned = studyBlocksPlanned([
      { kind: 'block', title: '📚 Fin', subject_id: 's', planned_hours: 2 },
      { kind: 'block', title: 'Gym', subject_id: 's', planned_hours: 1 },
      { kind: 'todo', title: '📚 Fin', subject_id: 's', planned_hours: 1 },
    ])
    expect(Object.fromEntries(planned)).toEqual({ s: 2 })
  })
  it('cuts what is left into sessions of 2 h, minus what is planned', () => {
    const blocks = studyBlocksToCreate(new Map([['s', 7], ['m', 1.5], ['done', 2]]), new Map([['s', 2], ['done', 2]]))
    expect(blocks.map((b) => [b.subject_id, b.hours])).toEqual([['s', 2], ['s', 2], ['s', 1], ['m', 1.5]])
  })
})
