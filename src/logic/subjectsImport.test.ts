import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Exam, Subject, Topic } from '../data/types'
import { parseBackup, parseImport, parseJson } from './exchange'
import { mergePhases, parseSubjectsFile, planCounts, planSubjectsImport, topicChanges, topicIdsOf } from './subjectsImport'
import { buildSubjectsPrompt, SUBJECTS_EXAMPLE } from './subjectsPrompt'

const file = (subjects: unknown[]) => ({ format: '12wt-subjects', version: '1.0', subjects })

describe('subjects file', () => {
  it('the example in the instructions is a valid file', () => {
    const r = parseSubjectsFile(SUBJECTS_EXAMPLE)
    expect(r.issues).toEqual([])
    const [s] = r.subjects!
    expect(s.topics.map((t) => t.name)).toEqual(['1. Time value of money', '2. Cost of capital (WACC)', '3. Capital structure'])
    expect(s.exams[1]).toMatchObject({ kind: 'group', deliverables: [{ title: 'Company choice' }, { title: 'Presentation', time: '09:00' }] })
  })
  it('reads the JSON even inside a ```json block pasted from the chat', () => {
    const pasted = `Here you go:\n\`\`\`json\n${JSON.stringify(SUBJECTS_EXAMPLE)}\n\`\`\`\nSave it as a file.`
    expect(parseSubjectsFile(parseJson(pasted).value).issues).toEqual([])
  })
  it('the instructions exist in both languages and include the example', () => {
    for (const lang of ['en', 'es'] as const) {
      const p = buildSubjectsPrompt(lang, '2026-11-28')
      expect(p).toContain('2026-11-28')
      expect(p).toContain('"format": "12wt-subjects"')
    }
  })
  it('reads the version as "version", "schema_version" or "schemaVersion" (or none)', () => {
    const { version: _v, ...noVersion } = SUBJECTS_EXAMPLE
    for (const extra of [{}, { schema_version: '1.0' }, { schemaVersion: '1.0' }, { version: 1 }]) {
      expect(parseSubjectsFile({ ...noVersion, ...extra }).issues).toEqual([])
    }
    expect(parseSubjectsFile({ ...noVersion, schemaVersion: '3.0' }).issues).toEqual([{ code: 'version', detail: '3.0' }])
  })
  it('accepts decimal or empty weights, empty times, past dates and mixed topics', () => {
    const r = parseSubjectsFile(
      file([{ name: 'Econometría', topics: ['1. Intro', { name: '2. MCO', notes: 'supuestos' }], exams: [
        { kind: 'quiz', title: 'Quiz 1', date: '2026-10-07', time: null, weight: 7.5 },
        { kind: 'other', title: 'Participación', date: '2026-11-02', weight: null },
      ] }]),
    )
    expect(r.issues).toEqual([])
    expect(r.subjects![0].exams.map((e) => e.weight)).toEqual([7.5, null])
  })
  it('a subjects file is never read as a plan or a backup', () => {
    expect(parseImport(SUBJECTS_EXAMPLE, null).issues).toEqual([{ code: 'subjectsFile' }])
    expect(parseBackup(SUBJECTS_EXAMPLE).issues).toEqual([{ code: 'subjectsFile' }])
  })
  it('explains what is wrong', () => {
    expect(parseSubjectsFile({ schema_version: '1.0', goals: [] }).issues).toEqual([{ code: 'notSubjects' }])
    expect(parseSubjectsFile({ ...file([]), version: '2' }).issues[0].code).toBe('version')
    expect(parseSubjectsFile(file([])).issues).toEqual([{ code: 'notSubjects' }])
    const bad = parseSubjectsFile(
      file([
        { name: '', exams: [{ kind: 'exam', date: '10/03/2027', time: '9am', weight: 130 }] },
        { name: 'Macro' },
        { name: 'macro' },
      ]),
    )
    expect(bad.issues.map((i) => [i.code, i.path])).toEqual([
      ['required', 'subjects[0].name'],
      ['examKind', 'subjects[0].exams[0].kind'],
      ['date', 'subjects[0].exams[0].date'],
      ['time', 'subjects[0].exams[0].time'],
      ['number', 'subjects[0].exams[0].weight'],
      ['duplicateName', 'subjects[2].name'],
    ])
  })
})

describe('only adds what is new', () => {
  const subject: Subject = { id: 's1', name: 'Corporate Finance', color: null, info: 'mine', weekly_hours_target: 5, archived: false, sort_order: 0, created_at: '', updated_at: '' }
  const topic: Topic = { id: 't1', subject_id: 's1', name: '2. Cost of capital (WACC)', status: 'mastered', difficult: false, notes: '', sort_order: 0 }
  const exam: Exam = { id: 'e1', subject_id: 's1', kind: 'midterm', title: 'midterm', date: '2027-03-11', start_time: null, weight: 30, grade: 8, notes: '', created_at: '', updated_at: '' }

  it('keeps existing subjects, topics and exams untouched and adds the rest', () => {
    const { subjects } = parseSubjectsFile({ ...SUBJECTS_EXAMPLE, subjects: [...SUBJECTS_EXAMPLE.subjects, { name: 'Macro', topics: ['IS-LM', 'IS-LM'] }] })
    const plan = planSubjectsImport(subjects!, { subjects: [subject], topics: [topic], exams: [exam] })
    expect(plan.newSubjects.map((s) => s.name)).toEqual(['Macro'])
    expect(plan.newSubjects[0].topics.map((t) => t.name)).toEqual(['IS-LM'])
    expect(plan.additions).toHaveLength(1)
    expect(plan.additions[0].subject.id).toBe('s1')
    expect(plan.additions[0].topics.map((t) => t.name)).toEqual(['1. Time value of money', '3. Capital structure'])
    expect(plan.additions[0].exams.map((e) => e.title)).toEqual(['Valuation project', 'Final exam'])
    expect(plan.skipped).toBe(1) // the repeated IS-LM
    expect(plan.updated).toBe(2) // WACC (estimated hours) and the midterm (its topics)
    expect(planCounts(plan)).toEqual({ subjects: 1, topics: 3, exams: 2, updated: 2 })
  })
  it('importing the same file again adds nothing', () => {
    const { subjects } = parseSubjectsFile(file([{ name: 'Macro', topics: ['IS-LM'], exams: [{ kind: 'quiz', date: '2027-02-01' }] }]))
    const macro = { ...subject, id: 'm', name: 'macro' }
    const plan = planSubjectsImport(subjects!, {
      subjects: [macro],
      topics: [{ ...topic, subject_id: 'm', name: 'is-lm' }],
      exams: [{ ...exam, subject_id: 'm', kind: 'quiz', title: '', date: '2027-02-01' }],
    })
    expect(plan.newSubjects).toEqual([])
    expect(plan.additions).toEqual([])
    expect(plan.skipped).toBe(2)
  })
})

describe('exam period in the subjects file (updates, never duplicates)', () => {
  const subject: Subject = {
    id: 's1', name: 'Finance', color: null, info: '', weekly_hours_target: null, archived: false, sort_order: 0, created_at: '', updated_at: '',
    phases: [{ id: 'p1', name: 'Teoría', weight: null }, { id: 'p2', name: 'Ejercicios', weight: null }],
  }
  const topic: Topic = { id: 't1', subject_id: 's1', name: 'DCF', status: 'progress', difficult: false, notes: '', sort_order: 0, phases_done: ['p1'], weak_points: [{ id: 'w1', text: 'Beta', created_at: 'x', resolved: true }] }
  const exam: Exam = { id: 'e1', subject_id: 's1', kind: 'final', title: 'Final', date: '2027-01-14', start_time: null, weight: null, grade: null, notes: '', created_at: '', updated_at: '' }
  const read = (s: unknown) => parseSubjectsFile(file([s])).subjects!

  it('reads phases, estimates, phases done, weak points, exam topics and ready days', () => {
    const [s] = read({
      name: 'Finance', phases: ['Teoría', { name: 'Simulacro', weight: 40 }],
      topics: [{ name: 'DCF', estimated_hours: 8, phases_done: ['Teoría'], weak_points: ['WACC'] }, 'Bonds'],
      exams: [{ kind: 'final', title: 'Final', date: '2027-01-14', topics: ['DCF'], ready_days_before: 4 }],
    })
    expect(s.phases).toEqual([{ name: 'Teoría', weight: null }, { name: 'Simulacro', weight: 40 }])
    expect(s.topics[0]).toEqual({ name: 'DCF', notes: '', estimated_hours: 8, phases_done: ['Teoría'], weak_points: ['WACC'] })
    expect(s.topics[1]).toEqual({ name: 'Bonds', notes: '' }) // nothing given: nothing to update
    expect(s.exams[0]).toMatchObject({ topics: ['DCF'], ready_days_before: 4 })
    expect(parseSubjectsFile(file([{ name: 'X', topics: [{ name: 'a', estimated_hours: -2, weak_points: 'no' }] }])).issues.map((i) => i.path)).toEqual([
      'subjects[0].topics[0].estimated_hours',
      'subjects[0].topics[0].weak_points',
    ])
  })
  it('an existing topic/exam with exam-period data is updated, not added again', () => {
    const [s] = read({ name: 'finance', topics: [{ name: 'dcf', estimated_hours: 8 }, 'New one'], exams: [{ kind: 'final', title: 'final', date: '2027-01-14', ready_days_before: 2 }] })
    const plan = planSubjectsImport([s], { subjects: [subject], topics: [topic], exams: [exam] })
    expect(plan.additions[0].topics.map((t) => t.name)).toEqual(['New one'])
    expect(plan.additions[0].topicUpdates.map((u) => u.topic.id)).toEqual(['t1'])
    expect(plan.additions[0].examUpdates.map((u) => u.exam.id)).toEqual(['e1'])
    expect(planCounts(plan)).toMatchObject({ topics: 1, exams: 0, updated: 2 })
    expect(plan.skipped).toBe(0)
  })
  it('phases are matched by name, so the ticks stay; others are dropped', () => {
    let n = 0
    const merged = mergePhases(subject.phases!, [{ name: 'teoría', weight: 50 }, { name: 'Simulacro', weight: null }], () => `new${++n}`)
    expect(merged).toEqual([{ id: 'p1', name: 'teoría', weight: 50 }, { id: 'new1', name: 'Simulacro', weight: null }])
  })
  it('reads a phase description and hours/notes per phase (by phase name)', () => {
    const [s] = read({
      name: 'Finance', phases: [{ name: 'Teoría', description: 'Leer y subrayar' }, 'Ejercicios'],
      topics: [{ name: 'DCF', phase_hours: { Teoría: 3, Ejercicios: 2 }, phase_notes: { Ejercicios: 'Tema 4 del libro' } }],
    })
    expect(s.phases).toEqual([{ name: 'Teoría', weight: null, description: 'Leer y subrayar' }, { name: 'Ejercicios', weight: null }])
    expect(s.topics[0]).toMatchObject({ phase_hours: { Teoría: 3, Ejercicios: 2 }, phase_notes: { Ejercicios: 'Tema 4 del libro' } })
    expect(parseSubjectsFile(file([{ name: 'X', topics: [{ name: 'a', phase_hours: { A: -1 } }] }])).issues.map((i) => i.path)).toEqual(['subjects[0].topics[0].phase_hours.A'])
  })
  it('hours and notes per phase replace only the phases named; a description is kept when the file gives none', () => {
    const t = { ...topic, phase_hours: { p1: 1, p2: 1 }, phase_notes: { p1: 'mine' } }
    const changes = topicChanges(t, { name: 'DCF', notes: '', phase_hours: { ejercicios: 5, Unknown: 9 }, phase_notes: { Teoría: 'from file' } }, subject.phases!, () => 'x', 'now')
    expect(changes.phase_hours).toEqual({ p1: 1, p2: 5 })
    expect(changes.phase_notes).toEqual({ p1: 'from file' })
    const withDesc = [{ id: 'p1', name: 'Teoría', weight: null, description: 'Old' }]
    expect(mergePhases(withDesc, [{ name: 'Teoría', weight: null }], () => 'n')[0].description).toBe('Old')
    expect(mergePhases(withDesc, [{ name: 'Teoría', weight: null, description: 'New' }], () => 'n')[0].description).toBe('New')
    const [s] = read({ name: 'finance', topics: [{ name: 'dcf', phase_notes: { Teoría: 'x' } }] })
    expect(planSubjectsImport([s], { subjects: [subject], topics: [topic], exams: [] }).updated).toBe(1)
  })
  it('a topic gets phases done added (never unticked) and only new weak points', () => {
    const changes = topicChanges(topic, { name: 'DCF', notes: '', phases_done: ['Ejercicios', 'Unknown'], weak_points: ['beta', 'Duration'] }, subject.phases!, () => 'w2', 'now')
    expect(changes.phases_done).toEqual(['p1', 'p2'])
    // half done: added, but never over a phase that is done
    const half = topicChanges({ ...topic, phases_half: ['p2'] }, { name: 'DCF', notes: '', phases_done: ['Ejercicios'], phases_half: ['Teoría'] }, subject.phases!, () => 'w', 'now')
    expect([half.phases_done, half.phases_half]).toEqual([['p1', 'p2'], []])
    expect(topicChanges(topic, { name: 'DCF', notes: '', phases_half: ['Ejercicios'] }, subject.phases!, () => 'w', 'now').phases_half).toEqual(['p2'])
    expect(changes.weak_points!.map((w) => w.text)).toEqual(['Beta', 'Duration'])
    expect(changes.estimated_hours).toBeUndefined()
    expect(topicIdsOf(['dcf', 'gone', 'DCF'], [topic])).toEqual(['t1'])
  })
})

describe('examples/sample_subjects.json', () => {
  it('is a valid subjects file', () => {
    const json = JSON.parse(readFileSync(new URL('../../examples/sample_subjects.json', import.meta.url), 'utf8'))
    const r = parseSubjectsFile(json)
    expect(r.issues).toEqual([])
    expect(r.subjects!.map((s) => [s.name, s.topics.length, s.exams.length])).toEqual([['Financial Economics', 3, 2], ['Macroeconomics', 2, 1]])
  })
})
