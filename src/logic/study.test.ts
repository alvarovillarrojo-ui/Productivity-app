import { describe, expect, it } from 'vitest'
import type { Exam, FocusSession, StudyLog, Subject, Task, Topic } from '../data/types'
import { difficultTopics, examEvents, examIdOfEvent, nextExam, overallAverage, parseStudyTarget, studyBreakdown, studyEntries, studyHours, studyRangeFor, studyTargetKey, subjectGrades, topicProgress, upcomingClassWorks, examEndTime, deadlineGroup, deadlineColors, DEFAULT_DEADLINE_COLORS, distinctSubjectColors, plannedSubjectHours } from './study'

const exam = (over: Partial<Exam>): Exam => ({
  id: Math.random().toString(), subject_id: 's', kind: 'final', title: '', date: '2027-01-14', start_time: null,
  weight: null, grade: null, notes: '', created_at: '', updated_at: '', ...over,
})

describe('grades', () => {
  it('weighted average over graded exams', () => {
    // quiz 20% → 8, midterm 30% → 9, final 50% not yet
    const g = subjectGrades([exam({ weight: 20, grade: 8 }), exam({ weight: 30, grade: 9 }), exam({ weight: 50 })])
    expect(g.average).toBeCloseTo(8.6)
    expect(g).toMatchObject({ gradedWeight: 50, totalWeight: 100 })
  })
  it('simple average when there are no weights; null when nothing graded', () => {
    expect(subjectGrades([exam({ grade: 7 }), exam({ grade: 9 })]).average).toBe(8)
    expect(subjectGrades([exam({ weight: 40 })]).average).toBeNull()
  })
  it('overall average = mean of subjects that have grades', () => {
    expect(overallAverage([8, 9, null])).toBe(8.5)
    expect(overallAverage([null])).toBeNull()
  })
})

describe('study hours', () => {
  const task = (over: Partial<Task>): Task => ({
    id: Math.random().toString(), cycle_id: 'c', week_number: 3, title: '', tactic_id: null, planned_date: null,
    planned_hours: null, actual_hours: null, status: 'done', miss_reason: null, notes: '', created_at: '', updated_at: '', ...over,
  })
  const session = (over: Partial<FocusSession>): FocusSession => ({
    id: Math.random().toString(), task_id: null, task_title: '', date: '2026-11-24', started_at: '', minutes: 25, completed: true, ...over,
  })
  it('a block of several subjects: counts a pomodoro for the subject you were on, not twice for the block', () => {
    const block = task({ id: 'b', subject_id: 'cf', actual_hours: 1.5 })
    const onMacro = session({ task_id: 'b', subject_id: 'macro', minutes: 30, own_subject: true })
    expect(studyHours('cf', [block], [onMacro])).toBe(1)
    expect(studyHours('macro', [block], [onMacro])).toBe(0.5)
  })
  it('adds task hours and free pomodoros of the subject; pomodoros on a task are not counted twice', () => {
    const tasks = [task({ subject_id: 'cf', actual_hours: 2 }), task({ subject_id: 'cf', actual_hours: 1, week_number: 2 }), task({ subject_id: 'macro', actual_hours: 5 })]
    const sessions = [session({ subject_id: 'cf', minutes: 30 }), session({ task_id: 'x', subject_id: 'cf' }), session({ subject_id: 'macro' })]
    expect(studyHours('cf', tasks, sessions)).toBe(3.5)
    expect(studyHours('cf', tasks, sessions, { task: (t) => t.week_number === 3, session: (s) => s.date >= '2026-11-23' })).toBe(2.5)
  })
  it('chooses what counts: this week, this cycle or everything', () => {
    // Cycle c: 12 weeks from Mon 2026-09-07, so Wed 2026-11-25 is in week 12.
    const cycle = { id: 'c', start_date: '2026-09-07', length_weeks: 12 }
    const today = '2026-11-25'
    const tasks = [
      task({ subject_id: 'cf', actual_hours: 1, planned_date: '2026-11-24' }), // this week
      task({ subject_id: 'cf', actual_hours: 2, week_number: 12 }), // no date, current week
      task({ subject_id: 'cf', actual_hours: 4, planned_date: '2026-10-01', week_number: 4 }), // earlier in the cycle
      task({ subject_id: 'cf', actual_hours: 8, cycle_id: 'old', week_number: 3 }), // an older cycle
    ]
    const sessions = [session({ subject_id: 'cf', minutes: 60, date: '2026-11-23' }), session({ subject_id: 'cf', minutes: 60, date: '2026-06-01' })]
    const logs: StudyLog[] = [{ id: 'l', subject_id: 'cf', date: '2026-09-10', hours: 0.5, note: '', created_at: '' } as StudyLog]
    const h = (k: 'week' | 'cycle' | 'all') => studyHours('cf', tasks, sessions, studyRangeFor(k, today, cycle), logs)
    expect(h('week')).toBe(4) // 1 + 2 + 1 h pomodoro
    expect(h('cycle')).toBe(8.5) // + 4 + 0.5 logged
    expect(h('all')).toBe(17.5) // + 8 (old cycle) + 1 h old pomodoro
    expect(studyHours('cf', tasks, sessions, studyRangeFor('cycle', today, null), logs)).toBe(17.5) // no cycle: everything
  })
})

describe('exams and topics', () => {
  it('finds the next exam with days left', () => {
    const r = nextExam([exam({ id: 'a', date: '2027-01-14' }), exam({ id: 'b', date: '2026-12-03' }), exam({ id: 'old', date: '2026-11-01' })], '2026-11-24')
    expect([r!.exam.id, r!.daysLeft]).toEqual(['b', 9])
  })
  it('lists difficult topics not yet mastered, and progress', () => {
    const topic = (over: Partial<Topic>): Topic => ({ id: Math.random().toString(), subject_id: 's', name: 'x', status: 'todo', difficult: false, notes: '', sort_order: 0, ...over })
    const topics = [topic({ name: 'WACC', difficult: true }), topic({ name: 'APV', difficult: true, status: 'mastered' }), topic({ status: 'mastered' }), topic({})]
    expect(difficultTopics(topics).map((t) => t.name)).toEqual(['WACC'])
    expect(topicProgress(topics)).toBe(0.5)
  })
  it('puts the type first in an exam event, then the subject and the title', () => {
    const subject: Subject = { id: 's', name: 'Finanzas', color: '#e34948', info: '', weekly_hours_target: null, archived: false, sort_order: 0, created_at: '', updated_at: '' }
    const [ev] = examEvents([exam({ id: 'p', kind: 'project', title: 'Entrega 1' })], [subject], () => 'Proyecto', () => '#000')
    expect(ev.title).toBe('📝 Proyecto · Finanzas · Entrega 1')
  })
  it('an exam or one of its dates lasts its duration in the calendar (1 h if none)', () => {
    const subject: Subject = { id: 's', name: 'Fin', color: '#e34948', info: '', weekly_hours_target: null, archived: false, sort_order: 0, created_at: '', updated_at: '' }
    const evs = examEvents(
      [exam({ id: 'x', kind: 'group', start_time: '09:00', duration_hours: 2.5, deliverables: [{ id: 'd', title: 'Talk', date: '2026-12-01', start_time: '16:00', duration_hours: 0.25 }] })],
      [subject], () => 'G', () => '#000',
    )
    expect(evs.map((e) => [e.start_time, e.end_time])).toEqual([['16:00', '16:15'], ['09:00', '11:30']])
    expect(examEndTime('23:30', 2)).toBe('23:59') // never past midnight
    expect(examEndTime(null, 2)).toBeNull()
  })
  it('exams, quizzes and class works each have their own look', () => {
    expect((['final', 'midterm', 'other', 'quiz', 'project', 'group', 'assignment'] as const).map(deadlineGroup)).toEqual(['exam', 'exam', 'exam', 'quiz', 'work', 'work', 'work'])
    expect(deadlineColors({ quiz: '#111111' })).toEqual({ ...DEFAULT_DEADLINE_COLORS, quiz: '#111111' })
    expect(deadlineColors(null)).toEqual(DEFAULT_DEADLINE_COLORS)
  })
  it('turns exams into one-off calendar events', () => {
    const subject: Subject = { id: 's', name: 'Corporate Finance', color: '#e34948', info: '', weekly_hours_target: null, archived: false, sort_order: 0, created_at: '', updated_at: '' }
    const [ev] = examEvents([exam({ id: 'e1', title: '', start_time: '18:30' })], [subject], () => 'Final', () => '#e34948')
    expect(ev).toMatchObject({ id: 'exam:e1', title: '📖 Final · Corporate Finance', start_time: '18:30', end_time: '19:30', repeat_weekly: false, color: '#e34948' })
  })
})

describe('projects with several dates', () => {
  const subject: Subject = { id: 's', name: 'Strategy', color: '#2a78d6', info: '', weekly_hours_target: null, archived: false, sort_order: 0, created_at: '', updated_at: '' }
  const group = exam({
    id: 'g1', kind: 'group', title: '', date: '2026-12-15',
    deliverables: [
      { id: 'd1', title: 'Report', date: '2026-12-01', start_time: '23:00' },
      { id: 'd2', title: 'Presentation', date: '2026-12-10', start_time: null },
    ],
  })
  it('the next date can be a deliverable', () => {
    const r = nextExam([group, exam({ id: 'f', date: '2026-12-20' })], '2026-12-02')
    expect([r!.exam.id, r!.deliverable?.title, r!.daysLeft]).toEqual(['g1', 'Presentation', 8])
  })
  it('each deliverable is its own calendar event, linked back to the project', () => {
    const evs = examEvents([group], [subject], () => 'Group work', (_e, d) => (d ? 'deliverable' : 'final'))
    expect(evs.map((e) => [e.id, e.title, e.date])).toEqual([
      ['exam:g1:d1', '📝 Group work · Strategy — Report', '2026-12-01'],
      ['exam:g1:d2', '📝 Group work · Strategy — Presentation', '2026-12-10'],
      ['exam:g1', '📝 Group work · Strategy', '2026-12-15'],
    ])
    expect(evs.map((e) => e.color)).toEqual(['deliverable', 'deliverable', 'final'])
    expect(evs.every((e) => e.kind === 'deadline')).toBe(true)
    expect(evs.map((e) => examIdOfEvent(e.id))).toEqual(['g1', 'g1', 'g1'])
    expect(examIdOfEvent('abc')).toBeNull()
  })
})

describe('hours per topic and per exam/project', () => {
  const task = (over: Partial<Task>): Task => ({
    id: Math.random().toString(), cycle_id: 'c', week_number: 1, title: '', tactic_id: null, planned_date: null,
    planned_hours: null, actual_hours: null, status: 'done', miss_reason: null, notes: '', created_at: '', updated_at: '', subject_id: 's', ...over,
  })
  const session = (over: Partial<FocusSession>): FocusSession => ({
    id: Math.random().toString(), task_id: null, task_title: '', date: '2026-11-24', started_at: '', minutes: 30, completed: true, subject_id: 's', ...over,
  })
  const log = (over: Partial<StudyLog>): StudyLog => ({
    id: Math.random().toString(), subject_id: 's', topic_id: null, exam_id: null, date: '2026-11-24', hours: 1, note: '', created_at: '', ...over,
  })
  const topics: Topic[] = [{ id: 'wacc', subject_id: 's', name: 'WACC', status: 'todo', difficult: false, notes: '', sort_order: 0 }]
  const exams = [exam({ id: 'case', kind: 'group' })]

  it('adds tasks, free pomodoros and logged time, split by what they were for', () => {
    const tasks = [task({ actual_hours: 2, topic_id: 'wacc' }), task({ actual_hours: 1 }), task({ actual_hours: 3, subject_id: 'other' })]
    const sessions = [session({ minutes: 30, exam_id: 'case' }), session({ minutes: 25, task_id: 'x', topic_id: 'wacc' })]
    const logs = [log({ hours: 1.5, exam_id: 'case' }), log({ hours: 0.5, topic_id: 'deleted-topic' }), log({ subject_id: 'other' })]
    const b = studyBreakdown('s', topics, exams, tasks, sessions, logs)
    expect(b.topics.get('wacc')).toBe(2)
    expect(b.exams.get('case')).toBe(2)
    expect(b.general).toBe(1.5) // the plain task + the log of a deleted topic
    expect(b.total).toBe(5.5)
    expect(studyHours('s', tasks, sessions, {}, logs)).toBe(5.5)
  })
  it('lists the pieces behind each line, with where they come from', () => {
    const tasks = [task({ id: 't1', title: 'Leer', actual_hours: 2, topic_id: 'wacc' })]
    const sessions = [session({ id: 'p1', minutes: 30, exam_id: 'case' })]
    const logs = [log({ id: 'l1', hours: 1, note: 'repaso' })]
    const e = studyEntries('s', topics, exams, tasks, sessions, logs)
    expect(e.get('wacc')!.map((p) => [p.source, p.id, p.title])).toEqual([['task', 't1', 'Leer']])
    expect(e.get('case')!.map((p) => [p.source, p.id, p.hours])).toEqual([['session', 'p1', 0.5]])
    expect(e.get('general')!.map((p) => [p.source, p.id, p.title])).toEqual([['log', 'l1', 'repaso']])
  })
  it('respects the range (e.g. this week)', () => {
    const logs = [log({ date: '2026-11-24' }), log({ date: '2026-11-10' })]
    expect(studyHours('s', [], [], { log: (l) => l.date >= '2026-11-23' }, logs)).toBe(1)
  })
  it('encodes the choice of topic or exam for a select', () => {
    expect(studyTargetKey({ topic_id: 'a' })).toBe('topic:a')
    expect(studyTargetKey({ exam_id: 'b' })).toBe('exam:b')
    expect(studyTargetKey({})).toBe('')
    expect(parseStudyTarget('exam:b')).toEqual({ topic_id: null, exam_id: 'b' })
    expect(parseStudyTarget('')).toEqual({ topic_id: null, exam_id: null })
  })
})

describe('upcoming class works', () => {
  const sub = (id: string, archived = false): Subject => ({ id, name: id, color: null, info: '', weekly_hours_target: null, archived, sort_order: 0, created_at: '', updated_at: '' })
  const subjects = [sub('s'), sub('old', true)]
  const today = '2026-12-01'
  it('lists works (not exams) with dates to come, nearest first, within the range', () => {
    const group = exam({ id: 'g', kind: 'group', date: '2026-12-20', deliverables: [{ id: 'd', title: 'Presentation', date: '2026-12-10', start_time: null }] })
    const project = exam({ id: 'p', kind: 'project', date: '2026-12-05' })
    const past = exam({ id: 'x', kind: 'assignment', date: '2026-11-20' })
    const final = exam({ id: 'f', kind: 'final', date: '2026-12-03' })
    const archived = exam({ id: 'a', kind: 'group', subject_id: 'old', date: '2026-12-04' })
    const all = upcomingClassWorks([group, project, past, final, archived], subjects, today, null)
    expect(all.map((w) => [w.exam.id, w.daysLeft, w.dates.length])).toEqual([['p', 4, 1], ['g', 9, 2]])
    expect(upcomingClassWorks([group, project], subjects, today, 7).map((w) => w.exam.id)).toEqual(['p'])
    // A presentation already given: only the hand-in remains.
    expect(upcomingClassWorks([group], subjects, '2026-12-15', null)[0].dates.map((d) => d.date)).toEqual(['2026-12-20'])
  })
})

describe('one colour per subject', () => {
  const pal = ['#a', '#b', '#c']
  it('gives free colours to subjects without one', () => {
    expect(distinctSubjectColors([{ id: '1', color: '#b' }, { id: '2', color: null }, { id: '3', color: null }], false, pal)).toEqual({ '2': '#a', '3': '#c' })
  })
  it('fixes repeats only when asked, keeping the first', () => {
    const subs = [{ id: '1', color: '#a' }, { id: '2', color: '#A' }]
    expect(distinctSubjectColors(subs, false, pal)).toEqual({})
    expect(distinctSubjectColors(subs, true, pal)).toEqual({ '2': '#b' })
  })
  it('starts again when the palette runs out', () => {
    const subs = ['1', '2', '3', '4'].map((id) => ({ id, color: null }))
    expect(distinctSubjectColors(subs, false, pal)).toEqual({ '1': '#a', '2': '#b', '3': '#c', '4': '#a' })
  })
})

describe('planned hours per subject in a week', () => {
  const base = { cycle_id: 'c', week_number: 1, tactic_id: 't', planned_date: null, actual_hours: null, status: 'todo', miss_reason: null, notes: '', created_at: '', updated_at: '' } as const
  it('shares a block between its lines and skips tasks inside it', () => {
    const block = { ...base, id: 'b', title: 'B', kind: 'block', planned_hours: 2, subject_id: 'fin', subject_items: [{ subject_id: 'fin' }, { subject_id: 'mkt' }] } as Task
    const inside = { ...base, id: 'i', title: 'I', planned_hours: 1, subject_id: 'mkt', block_id: 'b' } as Task
    const alone = { ...base, id: 'a', title: 'A', planned_hours: 0.5, subject_id: 'fin' } as Task
    expect(plannedSubjectHours([block, inside, alone])).toEqual({ fin: 1.5, mkt: 1 })
  })
  it('a block with no subject takes those of its tasks inside', () => {
    const block = { ...base, id: 'b', title: 'B', kind: 'block', planned_hours: 3 } as Task
    const in1 = { ...base, id: 'i1', title: 'I', subject_id: 'fin', block_id: 'b' } as Task
    const in2 = { ...base, id: 'i2', title: 'I', subject_id: 'mkt', block_id: 'b' } as Task
    expect(plannedSubjectHours([block, in1, in2])).toEqual({ fin: 1.5, mkt: 1.5 })
  })
})
