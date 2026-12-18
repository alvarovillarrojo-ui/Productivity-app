// "Import subjects": a JSON file with your subjects, their topics and their
// exams/projects, usually written by Claude in another chat from your course
// guides (see logic/subjectsPrompt.ts for the instructions it gets).
//
// FORMAT
//   { "format": "12wt-subjects", "version": "1.0" (also read as "schema_version"
//     or "schemaVersion"; it may be left out),
//     "subjects": [ { "name", "info"?, "weekly_hours_target"?,
//       "phases"?: [ "Phase name" | { "name", "weight"?, "description"? } ],
//       "topics"?: [ "Topic name" | { "name", "notes"?, "estimated_hours"?,
//                    "phase_hours"?: { "Phase name": hours },
//                    "phase_notes"?: { "Phase name": "text" },
//                    "phases_done"?: ["Phase name"], "phases_half"?: ["Phase name"],
//                    "weak_points"?: ["text"] } ],
//       "exams"?: [ { "kind", "title"?, "date", "time"?, "weight"?, "notes"?,
//                     "topics"?: ["Topic name"], "ready_days_before"?,
//                     "deliverables"?: [ { "title", "date", "time"? } ] } ] } ] }
//
// Importing never deletes or duplicates. New subjects, topics and exams are
// added; ones that already exist (same name, ignoring capitals) are UPDATED
// only with what the file gives for the exam period: phases (by name, so the
// ticks stay; a description given replaces the old one), estimated hours,
// hours and notes per phase (the phases named are replaced, the others
// kept), phases done (added, never unticked), weak
// points (new texts added), the exam's topics and its "ready" days. Their
// other fields (info, notes, dates…) are not touched.
// Pure functions (no database), tested in subjectsImport.test.ts.
import { EXAM_KINDS, type Exam, type ExamKind, type ISODate, type StudyPhase, type Subject, type Topic, type WeakPoint } from '../data/types'
import { nameKey, SUBJECTS_FORMAT, type DataIssue } from './exchange'
import { isValidDate } from './weeks'
import { isValidTime } from './calendar'

export { SUBJECTS_FORMAT }
export const SUBJECTS_VERSION = '1.0'

export interface FileTopic {
  name: string
  notes: string
  /** undefined = not in the file (keep what the app has). */
  estimated_hours?: number | null
  /** Names of the phases already done. */
  phases_done?: string[]
  /** Names of the phases half done. */
  phases_half?: string[]
  weak_points?: string[]
  /** Expected hours per phase, by phase name. */
  phase_hours?: Record<string, number>
  /** Notes per phase, by phase name. */
  phase_notes?: Record<string, string>
}

export interface FilePhase {
  name: string
  weight: number | null
  /** undefined = not in the file (keep the app's). */
  description?: string
}

export interface FileExam {
  kind: ExamKind
  title: string
  date: ISODate
  time: string | null
  weight: number | null
  notes: string
  deliverables: { title: string; date: ISODate; time: string | null }[]
  /** Names of the topics it covers (undefined = not in the file). */
  topics?: string[]
  ready_days_before?: number | null
}

export interface FileSubject {
  name: string
  info: string
  weekly_hours_target: number | null
  /** undefined = not in the file. */
  phases?: FilePhase[]
  topics: FileTopic[]
  exams: FileExam[]
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const MAX_ISSUES = 30

/** Checks a subjects file and turns it into clean data (or a list of problems). */
export function parseSubjectsFile(input: unknown): { issues: DataIssue[]; subjects: FileSubject[] | null } {
  const issues: DataIssue[] = []
  const add = (code: DataIssue['code'], path?: string, detail?: string) => {
    if (issues.length < MAX_ISSUES) issues.push({ code, path, detail })
  }
  if (!isObj(input)) return { issues: [{ code: 'notObject' }], subjects: null }
  if (input.format !== SUBJECTS_FORMAT || !Array.isArray(input.subjects)) return { issues: [{ code: 'notSubjects' }], subjects: null }
  // The prompt writes "version"; other spellings are accepted too. No version at all is fine.
  const version = input.version ?? input.schema_version ?? input.schemaVersion
  if (version !== undefined && version !== null && !['1', '1.0'].includes(String(version))) {
    return { issues: [{ code: 'version', detail: String(version) }], subjects: null }
  }

  const text = (v: unknown, path: string, required = false): string => {
    if (v === undefined || v === null) {
      if (required) add('required', path)
      return ''
    }
    if (typeof v !== 'string') {
      add('text', path)
      return ''
    }
    if (required && !v.trim()) add('required', path)
    return v.trim()
  }
  const num = (v: unknown, path: string, max?: number): number | null => {
    if (v === undefined || v === null || v === '') return null
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || (max !== undefined && v > max)) {
      add('number', path)
      return null
    }
    return v
  }
  const date = (v: unknown, path: string): ISODate => {
    if (typeof v !== 'string' || !isValidDate(v)) add('date', path, v === undefined ? undefined : String(v))
    return typeof v === 'string' ? v : ''
  }
  const time = (v: unknown, path: string): string | null => {
    if (v === undefined || v === null || v === '') return null
    if (typeof v !== 'string' || !isValidTime(v)) {
      add('time', path)
      return null
    }
    return v
  }
  const list = (v: unknown, path: string): unknown[] => {
    if (v === undefined || v === null) return []
    if (!Array.isArray(v)) {
      add('list', path)
      return []
    }
    return v
  }

  /** A list of names/texts (or undefined when the key is missing). */
  const names = (v: unknown, path: string): string[] | undefined => {
    if (v === undefined || v === null) return undefined
    if (!Array.isArray(v)) return (add('list', path), undefined)
    return v.flatMap((x, k) => (typeof x === 'string' && x.trim() ? [x.trim()] : (add('text', `${path}[${k}]`), [])))
  }
  /** { "Phase name": value } (or undefined when the key is missing). */
  const byPhase = <V>(v: unknown, path: string, value: (x: unknown, p: string) => V | undefined): Record<string, V> | undefined => {
    if (v === undefined || v === null) return undefined
    if (!isObj(v)) return (add('notObject', path), undefined)
    const out: Record<string, V> = {}
    for (const [k, x] of Object.entries(v)) {
      const val = value(x, `${path}.${k}`)
      if (k.trim() && val !== undefined) out[k.trim()] = val
    }
    return out
  }
  /** Only set when the key is in the file. */
  const opt = <K extends string, V>(key: K, v: V | undefined): { [k in K]?: V } => (v === undefined ? {} : ({ [key]: v } as { [k in K]?: V }))

  const subjects: FileSubject[] = []
  const seen = new Set<string>()
  input.subjects.forEach((raw, i) => {
    const p = `subjects[${i}]`
    if (!isObj(raw)) return add('notObject', p)
    const name = text(raw.name, `${p}.name`, true)
    if (name && seen.has(nameKey(name))) add('duplicateName', `${p}.name`, name)
    seen.add(nameKey(name))
    const topics = list(raw.topics, `${p}.topics`).flatMap((tp, j): FileTopic[] => {
      const tPath = `${p}.topics[${j}]`
      if (typeof tp === 'string') return tp.trim() ? [{ name: tp.trim(), notes: '' }] : (add('required', tPath), [])
      if (!isObj(tp)) return (add('notObject', tPath), [])
      return [
        {
          name: text(tp.name, `${tPath}.name`, true),
          notes: text(tp.notes, `${tPath}.notes`),
          ...opt('estimated_hours', 'estimated_hours' in tp ? num(tp.estimated_hours, `${tPath}.estimated_hours`) : undefined),
          ...opt('phases_done', names(tp.phases_done, `${tPath}.phases_done`)),
          ...opt('phases_half', names(tp.phases_half, `${tPath}.phases_half`)),
          ...opt('weak_points', names(tp.weak_points, `${tPath}.weak_points`)),
          ...opt('phase_hours', byPhase(tp.phase_hours, `${tPath}.phase_hours`, (x, q) => num(x, q) ?? undefined)),
          ...opt('phase_notes', byPhase(tp.phase_notes, `${tPath}.phase_notes`, (x, q) => text(x, q) || undefined)),
        },
      ]
    })
    const exams = list(raw.exams, `${p}.exams`).flatMap((ex, j): FileExam[] => {
      const ePath = `${p}.exams[${j}]`
      if (!isObj(ex)) return (add('notObject', ePath), [])
      const kind = (ex.kind ?? 'other') as ExamKind
      if (!EXAM_KINDS.includes(kind)) add('examKind', `${ePath}.kind`, String(ex.kind))
      const deliverables = list(ex.deliverables, `${ePath}.deliverables`).flatMap((d, k) => {
        const dPath = `${ePath}.deliverables[${k}]`
        if (!isObj(d)) return (add('notObject', dPath), [])
        return [{ title: text(d.title, `${dPath}.title`, true), date: date(d.date, `${dPath}.date`), time: time(d.time, `${dPath}.time`) }]
      })
      return [
        {
          kind,
          title: text(ex.title, `${ePath}.title`),
          date: date(ex.date, `${ePath}.date`),
          time: time(ex.time, `${ePath}.time`),
          weight: num(ex.weight, `${ePath}.weight`, 100),
          notes: text(ex.notes, `${ePath}.notes`),
          deliverables,
          ...opt('topics', names(ex.topics, `${ePath}.topics`)),
          ...opt('ready_days_before', 'ready_days_before' in ex ? num(ex.ready_days_before, `${ePath}.ready_days_before`, 60) : undefined),
        },
      ]
    })
    const phases =
      raw.phases === undefined || raw.phases === null
        ? undefined
        : list(raw.phases, `${p}.phases`).flatMap((ph, j): FilePhase[] => {
            const phPath = `${p}.phases[${j}]`
            if (typeof ph === 'string') return ph.trim() ? [{ name: ph.trim(), weight: null }] : (add('required', phPath), [])
            if (!isObj(ph)) return (add('notObject', phPath), [])
            return [
              {
                name: text(ph.name, `${phPath}.name`, true),
                weight: num(ph.weight, `${phPath}.weight`, 100),
                ...opt('description', 'description' in ph ? text(ph.description, `${phPath}.description`) : undefined),
              },
            ]
          })
    subjects.push({
      name,
      info: text(raw.info, `${p}.info`),
      weekly_hours_target: num(raw.weekly_hours_target, `${p}.weekly_hours_target`),
      ...opt('phases', phases),
      topics,
      exams,
    })
  })
  if (subjects.length === 0 && issues.length === 0) add('notSubjects')
  return issues.length ? { issues, subjects: null } : { issues: [], subjects }
}

/** What an import will do, shown before you confirm. */
export interface SubjectsPlan {
  /** Subjects that don't exist yet (with all their topics and exams). */
  newSubjects: FileSubject[]
  /** Subjects that exist already: their new topics and exams are added, and what exists is updated. */
  additions: {
    subject: Subject
    topics: FileTopic[]
    exams: FileExam[]
    /** The file's phases (undefined = keep the app's). */
    phases?: FilePhase[]
    /** Topics / exams that exist, with what the file says about them. */
    topicUpdates: { topic: Topic; file: FileTopic }[]
    examUpdates: { exam: Exam; file: FileExam }[]
  }[]
  /** Topics and exams already there with nothing new for them. */
  skipped: number
  /** Topics and exams already there that get updated. */
  updated: number
}

/** Does the file say anything for the exam period about this topic / exam? */
const hasTopicPlan = (t: FileTopic) =>
  t.estimated_hours !== undefined || t.phases_done !== undefined || t.phases_half !== undefined || t.weak_points !== undefined || t.phase_hours !== undefined || t.phase_notes !== undefined
const hasExamPlan = (e: FileExam) => e.topics !== undefined || e.ready_days_before !== undefined

/** How an exam is recognised: its title, or (without a title) its type and date. */
const examKey = (e: { kind: ExamKind; title: string; date: ISODate }) => (e.title.trim() ? nameKey(e.title) : `${e.kind}|${e.date}`)

/** Compares the file with what the app has, by name. Nothing is changed or deleted. */
export function planSubjectsImport(file: FileSubject[], existing: { subjects: Subject[]; topics: Topic[]; exams: Exam[] }): SubjectsPlan {
  const plan: SubjectsPlan = { newSubjects: [], additions: [], skipped: 0, updated: 0 }
  const byName = new Map(existing.subjects.map((s) => [nameKey(s.name), s]))
  for (const fs of file) {
    const subject = byName.get(nameKey(fs.name))
    if (!subject) {
      // Repeated names inside the file itself are kept only once.
      const uniqTopics = uniqueBy(fs.topics, (t) => nameKey(t.name))
      const uniqExams = uniqueBy(fs.exams, examKey)
      plan.skipped += fs.topics.length - uniqTopics.length + fs.exams.length - uniqExams.length
      plan.newSubjects.push({ ...fs, topics: uniqTopics, exams: uniqExams })
      continue
    }
    const haveTopics = new Map(existing.topics.filter((t) => t.subject_id === subject.id).map((t) => [nameKey(t.name), t]))
    const haveExams = new Map(existing.exams.filter((e) => e.subject_id === subject.id).map((e) => [examKey(e), e]))
    const fileTopics = uniqueBy(fs.topics, (t) => nameKey(t.name))
    const fileExams = uniqueBy(fs.exams, examKey)
    const topics = fileTopics.filter((t) => !haveTopics.has(nameKey(t.name)))
    const exams = fileExams.filter((e) => !haveExams.has(examKey(e)))
    const topicUpdates = fileTopics.filter((t) => haveTopics.has(nameKey(t.name)) && hasTopicPlan(t)).map((file) => ({ topic: haveTopics.get(nameKey(file.name))!, file }))
    const examUpdates = fileExams.filter((e) => haveExams.has(examKey(e)) && hasExamPlan(e)).map((file) => ({ exam: haveExams.get(examKey(file))!, file }))
    plan.updated += topicUpdates.length + examUpdates.length
    plan.skipped += fs.topics.length - topics.length + fs.exams.length - exams.length - topicUpdates.length - examUpdates.length
    if (topics.length || exams.length || topicUpdates.length || examUpdates.length || fs.phases !== undefined) {
      plan.additions.push({ subject, topics, exams, ...(fs.phases !== undefined ? { phases: fs.phases } : {}), topicUpdates, examUpdates })
    }
  }
  return plan
}

function uniqueBy<T>(list: T[], key: (x: T) => string): T[] {
  const seen = new Set<string>()
  return list.filter((x) => {
    const k = key(x)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

/** Counts for the preview. */
export function planCounts(plan: SubjectsPlan): { subjects: number; topics: number; exams: number; updated: number } {
  const all = [...plan.newSubjects, ...plan.additions]
  return {
    subjects: plan.newSubjects.length,
    topics: all.reduce((s, x) => s + x.topics.length, 0),
    exams: all.reduce((s, x) => s + x.exams.length, 0),
    updated: plan.updated,
  }
}

// ---------- merging what the file says into what the app has ----------

/**
 * The file's phases, keeping the id of phases with the same name (so topics
 * keep their ticks). Phases not in the file are dropped.
 */
export function mergePhases(current: StudyPhase[], file: FilePhase[], newId: () => string): StudyPhase[] {
  const byName = new Map(current.map((p) => [nameKey(p.name), p]))
  return uniqueBy(file, (p) => nameKey(p.name)).map((p) => {
    const old = byName.get(nameKey(p.name))
    const description = p.description !== undefined ? p.description || null : (old?.description ?? null)
    return { id: old?.id ?? newId(), name: p.name, weight: p.weight, ...(description ? { description } : {}) }
  })
}

/** Phase names → ids of this subject's phases (unknown names are ignored). */
export function phaseIdsOf(names: string[], phases: StudyPhase[]): string[] {
  const byName = new Map(phases.map((p) => [nameKey(p.name), p.id]))
  return names.flatMap((n) => byName.get(nameKey(n)) ?? [])
}

/** Topic names → ids of this subject's topics (unknown names are ignored). */
export function topicIdsOf(names: string[], topics: Pick<Topic, 'id' | 'name'>[]): string[] {
  const byName = new Map(topics.map((t) => [nameKey(t.name), t.id]))
  return [...new Set(names.flatMap((n) => byName.get(nameKey(n)) ?? []))]
}

/**
 * What changes in a topic: estimated hours (when given), hours and notes per
 * phase (the phases named), phases done added
 * (never unticked) and new weak points (texts it doesn't have yet).
 */
export function topicChanges(
  topic: Pick<Topic, 'phases_done' | 'weak_points' | 'phase_hours' | 'phase_notes'> & Partial<Pick<Topic, 'phases_half'>>,
  file: FileTopic,
  phases: StudyPhase[],
  newId: () => string,
  now: string,
): Partial<Topic> {
  const changes: Partial<Topic> = {}
  if (file.estimated_hours !== undefined) changes.estimated_hours = file.estimated_hours
  // Per phase (by name): the phases named are replaced, the others kept.
  const perPhase = <V>(have: Record<string, V> | null | undefined, given: Record<string, V>): Record<string, V> => {
    const next = { ...(have ?? {}) }
    for (const [name, v] of Object.entries(given)) for (const id of phaseIdsOf([name], phases)) next[id] = v
    return next
  }
  if (file.phase_hours !== undefined) changes.phase_hours = perPhase(topic.phase_hours, file.phase_hours)
  if (file.phase_notes !== undefined) changes.phase_notes = perPhase(topic.phase_notes, file.phase_notes)
  if (file.phases_done !== undefined) {
    const done = new Set([...(topic.phases_done ?? []), ...phaseIdsOf(file.phases_done, phases)])
    changes.phases_done = phases.map((p) => p.id).filter((id) => done.has(id))
  }
  // Half done: added like the ticks, never over a phase that is done.
  if (file.phases_half !== undefined || changes.phases_done) {
    const done = new Set(changes.phases_done ?? topic.phases_done ?? [])
    const half = new Set([...(topic.phases_half ?? []), ...phaseIdsOf(file.phases_half ?? [], phases)])
    changes.phases_half = phases.map((p) => p.id).filter((id) => half.has(id) && !done.has(id))
  }
  if (file.weak_points !== undefined) {
    const have = new Set((topic.weak_points ?? []).map((w) => nameKey(w.text)))
    const added: WeakPoint[] = uniqueBy(file.weak_points, nameKey)
      .filter((text) => !have.has(nameKey(text)))
      .map((text) => ({ id: newId(), text, created_at: now, resolved: false }))
    if (added.length) changes.weak_points = [...(topic.weak_points ?? []), ...added]
  }
  return changes
}
