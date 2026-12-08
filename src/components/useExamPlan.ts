// Everything the exam period needs, live: the settings, the margin factor
// (from the active cycle's execution) and the table of exams by ready date.
// Used by Students → Exam period and by Home's warning.
import * as repo from '../data/repo'
import { useActiveCycle, useCycleTasks, useGoals, useTactics } from '../data/hooks'
import { useLive } from '../data/useLive'
import type { Exam, ExamPeriod, Subject, Topic } from '../data/types'
import { DEFAULT_EXAM_PERIOD, examPlan, marginFactor, type ExamRow, type Margin } from '../logic/examPlan'
import { cycleExecution } from '../logic/metrics'
import { defaultWeek, todayISO, weekNumberOf } from '../logic/weeks'

export interface ExamPlanData {
  period: ExamPeriod
  margin: Margin
  rows: ExamRow[]
  subjects: Subject[]
  topics: Topic[]
  exams: Exam[]
  today: string
}

export function useExamPlan(): ExamPlanData {
  const today = todayISO()
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  const topics = useLive(() => repo.listTopics(), [], [] as Topic[])
  const exams = useLive(() => repo.listExams(), [], [] as Exam[])
  const saved = useLive(async () => (await repo.getSetting('examPeriod')) ?? null, [], null as ExamPeriod | null)
  const period: ExamPeriod = { ...DEFAULT_EXAM_PERIOD, ...(saved ?? {}) }
  const cycle = useActiveCycle() ?? null
  const goals = useGoals(cycle?.id)
  const tactics = useTactics(cycle?.id)
  const tasks = useCycleTasks(cycle?.id)
  // The cycle's weeks up to this one (none before the cycle starts).
  const weeks = cycle && weekNumberOf(cycle, today) >= 1 ? cycleExecution(cycle, tasks, goals, tactics, today).slice(0, defaultWeek(cycle, today)).map((w) => w.overall) : []
  const margin = marginFactor(period, weeks)
  const active = new Set(subjects.filter((s) => !s.archived).map((s) => s.id))
  const rows = examPlan({ exams: exams.filter((e) => active.has(e.subject_id)), subjects, topics, period, factor: margin.factor, today })
  return { period, margin, rows, subjects, topics, exams, today }
}

/** Saves a change to the exam period settings. */
export async function saveExamPeriod(current: ExamPeriod, changes: Partial<ExamPeriod>): Promise<void> {
  await repo.setSetting('examPeriod', { ...current, ...changes })
}
