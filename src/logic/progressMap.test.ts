import { describe, expect, it } from 'vitest'
import type { Exam, ExamPeriod, StudyPhase, Topic } from '../data/types'
import { cellApplies, daysToReady, mapLoggedHours, nextCellState, nextStep, nextStudyExam, pace, subjectProgress } from './progressMap'
import { phaseProgress, topicDone, topicHoursLeft, topicStatus } from './examPlan'

const P = (id: string, weight: number | null = null): StudyPhase => ({ id, name: id, weight })
const T = (id: string, over: Partial<Topic> = {}): Topic => ({ id, subject_id: 's', name: id, status: 'todo', difficult: false, notes: '', sort_order: 0, ...over })
const phases = [P('teoria'), P('ejercicios'), P('mock')]

describe('half-done phases', () => {
  it('count half in the topic %, hours left and "how am I doing"', () => {
    const t = T('1', { phase_hours: { teoria: 4, ejercicios: 4, mock: 2 }, phases_done: ['teoria'], phases_half: ['ejercicios'] })
    expect(topicDone(t, phases)).toBeCloseTo(0.6) // (4 + 2) / 10
    expect(topicHoursLeft(t, phases)).toBe(4) // 2 of ejercicios + 2 of mock
    const r = phaseProgress([t], phases)
    expect(r.done).toBe(6)
    expect(r.rows[1].topicsDone).toBe(0.5)
    expect(topicStatus(T('2', { phases_half: ['mock'] }), phases)).toBe('progress')
  })
  it('without hours, the weights count (half counts half)', () => {
    expect(topicDone(T('1', { phases_half: ['teoria'] }), phases)).toBeCloseTo(1 / 6)
  })
  it('a phase with 0 hours does not apply and is left out of the %', () => {
    const t = T('1', { phase_hours: { teoria: 3, ejercicios: 0, mock: 1 }, phases_done: ['teoria', 'mock'] })
    expect(topicDone(t, phases)).toBe(1)
    expect(phaseProgress([t, T('2')], phases).rows[1].topics).toBe(1)
    expect(cellApplies(0)).toBe(false)
    expect(cellApplies(null)).toBe(true)
  })
})

describe('progress map', () => {
  it('a tap moves forward none → half → done → none; back goes done → half → none', () => {
    expect([nextCellState('none'), nextCellState('half'), nextCellState('done')]).toEqual(['half', 'done', 'none'])
    expect([nextCellState('done', -1), nextCellState('half', -1), nextCellState('none', -1)]).toEqual(['half', 'none', 'none'])
  })
  it('next step: first open cell, topic by topic; the mock only once the rest of the topic is done', () => {
    const a = T('a', { phases_done: ['teoria'] })
    const b = T('b')
    expect(nextStep([a, b], phases)).toEqual({ topicId: 'a', phaseId: 'ejercicios' })
    const a2 = T('a', { phases_done: ['teoria', 'ejercicios'] })
    expect(nextStep([a2, b], phases)).toEqual({ topicId: 'a', phaseId: 'mock' })
    // mock not proposed before the theory of the same topic
    expect(nextStep([T('c', { phases_done: ['mock'] })], phases)).toEqual({ topicId: 'c', phaseId: 'teoria' })
    // a half-done cell is still the next step
    expect(nextStep([T('d', { phases_half: ['teoria'] })], phases)).toEqual({ topicId: 'd', phaseId: 'teoria' })
  })
  it('next step skips phases that do not apply; none when all is done or there are no phases', () => {
    const t = T('a', { phase_hours: { teoria: 2, ejercicios: 0, mock: 1 }, phases_done: ['teoria'] })
    expect(nextStep([t], phases)).toEqual({ topicId: 'a', phaseId: 'mock' })
    expect(nextStep([T('x', { phases_done: ['teoria', 'ejercicios', 'mock'] })], phases)).toBeNull()
    expect(nextStep([T('x')], [])).toBeNull()
    expect(nextStep([], phases)).toBeNull()
  })
  it('subject %: by expected hours, else the topics average', () => {
    const h = subjectProgress([T('1', { phase_hours: { teoria: 6, ejercicios: 3, mock: 1 }, phases_done: ['teoria'], phases_half: ['ejercicios'] })], phases)
    expect([h.pct, h.hoursDone, h.hoursExpected]).toEqual([0.75, 7.5, 10])
    expect(subjectProgress([T('1', { phases_done: ['teoria'] }), T('2')], phases).pct).toBeCloseTo(1 / 6)
  })
})

describe('pace', () => {
  // 2 h every day, from Monday 4 Jan to the ready date Thursday 14 Jan = 10 days = 20 h.
  const period: ExamPeriod = { start: '2027-01-04', weekday_hours: 2, weekend_hours: 2, exceptions: {}, margin: null }
  const base = { expected: 20, period, ready: '2027-01-14' }
  it('compares what you did with a steady pace up to the ready date', () => {
    expect(pace({ ...base, done: 8, today: '2027-01-09' })).toEqual({ should: 10, diff: -2, status: 'behind' }) // 5 of 10 days
    expect(pace({ ...base, done: 13, today: '2027-01-09' })!.status).toBe('ahead')
    expect(pace({ ...base, done: 10.2, today: '2027-01-09' })!.status).toBe('onTrack')
  })
  it('day 0 and after the ready date', () => {
    expect(pace({ ...base, done: 0, today: '2027-01-04' })).toEqual({ should: 0, diff: 0, status: 'onTrack' })
    expect(pace({ ...base, done: 0, today: '2026-12-20' })!.should).toBe(0)
    expect(pace({ ...base, done: 15, today: '2027-01-20' })).toEqual({ should: 20, diff: -5, status: 'behind' })
  })
  it('nothing without an exam period or expected hours', () => {
    expect(pace({ ...base, period: null, done: 1, today: '2027-01-09' })).toBeNull()
    expect(pace({ ...base, period: { ...period, start: null }, done: 1, today: '2027-01-09' })).toBeNull()
    expect(pace({ ...base, expected: 0, done: 0, today: '2027-01-09' })).toBeNull()
  })
  it('the next exam to study and the days to its ready date', () => {
    const ex = (id: string, date: string, kind: Exam['kind'] = 'final'): Exam => ({ id, subject_id: 's', kind, title: '', date, start_time: null, weight: null, grade: null, notes: '', created_at: '', updated_at: '' })
    const list = [ex('old', '2026-12-01'), ex('proj', '2027-01-05', 'project'), ex('f', '2027-01-17'), ex('m', '2027-01-12', 'midterm')]
    expect(nextStudyExam(list, 's', '2026-12-18')!.id).toBe('m')
    expect(daysToReady(ex('f', '2027-01-17'), '2027-01-10')).toBe(4)
  })
})

describe('hours logged in the map', () => {
  it('counts topics and study exams, not class works or loose hours', () => {
    const b = { topics: new Map([['t1', 2], ['t2', 1.5]]), exams: new Map([['final', 1], ['caso', 5.5]]) }
    const exams = [
      { id: 'final', kind: 'final' },
      { id: 'caso', kind: 'project' },
    ] as Pick<Exam, 'id' | 'kind'>[]
    expect(mapLoggedHours(b, exams)).toBe(4.5)
  })
})
