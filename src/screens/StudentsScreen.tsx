// Students ("Estudios"): your subjects.
//   /students      → overview: overall average vs goal, study hours this
//                    week, upcoming exams, one card per subject
//   /students/:id  → one subject: info, exams (weight, grade), topics
//                    (status, difficult, notes), study hours, this week's
//                    study tasks
// Exams also appear in the Calendar and in Day → deadlines radar.
import { Fragment, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import ExamPeriodTab from './ExamPeriodTab'
import * as repo from '../data/repo'
import { useActiveCycle, useGoals, useTactics } from '../data/hooks'
import { useLive } from '../data/useLive'
import {
  EXAM_KINDS,
  type Cycle,
  type Deliverable,
  type Exam,
  type ExamKind,
  type FocusSession,
  type StudyLog,
  type Subject,
  type StudyPhase,
  type Task,
  type Topic,
  type TopicStatus,
} from '../data/types'
import { useI18n } from '../i18n'
import TextField from '../components/TextField'
import NumberField, { MinutesField } from '../components/NumberField'
import ColorPicker from '../components/ColorPicker'
import SubjectWeekHours from '../components/SubjectWeekHours'
import TaskRow from '../components/TaskRow'
import TacticSelect, { minimumOf, tacticLabel } from '../components/TacticSelect'
import { goalColor } from '../components/colors'
import { subjectColorOf } from '../components/useCalendarEvents'
import ClassWorksCard from '../components/ClassWorksCard'
import { formatHours, formatPct } from '../logic/metrics'
import { isBlock } from '../logic/taskActions'
import { DEFAULT_STUDY_RANGE, STUDY_RANGES, difficultTopics, examDates, isClassWork, nextExam, overallAverage, studyBreakdown, studyEntries, type StudyPiece, studyHours, studyRangeFor, subjectGrades, topicProgress, type StudyBreakdown, type StudyRangeKind } from '../logic/study'
import StudyTargetSelect, { type StudyTarget } from '../components/StudyTargetSelect'
import { addDays, defaultWeek, todayISO } from '../logic/weeks'
import { DateInput, TimeInput } from '../components/DateTimeInput'
import { PhaseDetails, PhaseTicks, PhasesCard, WeakPoints } from '../components/StudyPhases'
import ProgressMap, { ProgressGrid, ProgressHeader } from '../components/ProgressMap'
import { daysToReady, mapLoggedHours, nextStudyExam, pace, subjectProgress } from '../logic/progressMap'
import { examTopics, hasPhaseHours, isStudyExam, openWeakPoints, phasesOf, readyDate, topicDone, topicEstimate, topicHoursLeft, DEFAULT_READY_DAYS } from '../logic/examPlan'

const DEFAULT_GRADE_GOAL = 9
const UPCOMING_DAYS = 30

const subjectColor = subjectColorOf
/** "Final", "Group work — Presentation". */
const examLabel = (e: Exam, d: Deliverable | null, kind: string) => `${e.title || kind}${d ? ` — ${d.title || '…'}` : ''}`
/** Projects and group work can have several dates (deliverables). */
const hasDeliverables = (kind: ExamKind) => kind === 'project' || kind === 'group'
const fmtGrade = (g: number | null) => (g === null ? '–' : (Math.round(g * 100) / 100).toLocaleString(undefined, { maximumFractionDigits: 2 }))

/** No limit: every task, pomodoro and log counts. */
const ALL_TIME = {}

/** Everything both views need, live. */
function useStudyData() {
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  const topics = useLive(() => repo.listTopics(), [], [] as Topic[])
  const exams = useLive(() => repo.listExams(), [], [] as Exam[])
  const tasks = useLive(repo.listStudyTasks, [], [] as Task[])
  const sessions = useLive(repo.listAllFocusSessions, [], [] as FocusSession[])
  const logs = useLive(() => repo.listStudyLogs(), [], [] as StudyLog[])
  const cycle = useActiveCycle() ?? null
  const today = todayISO()
  const week = cycle ? defaultWeek(cycle, today) : 0
  // "This week": tasks dated this week, or of the cycle's current week; pomodoros of this week.
  const inWeek = studyRangeFor('week', today, cycle)
  // The period chosen at the top of the tab (this week / this cycle / all).
  const range = useLive(async () => (await repo.getSetting('studyRange')) ?? DEFAULT_STUDY_RANGE, [], DEFAULT_STUDY_RANGE)
  const inRange = studyRangeFor(range, today, cycle)
  return { subjects, topics, exams, tasks, sessions, logs, cycle, today, week, inWeek, range, inRange }
}

/** "Show hours: This week · This cycle · All". */
function StudyRangePicker({ value }: { value: StudyRangeKind }) {
  const { t } = useI18n()
  const r = t.students.range
  return (
    <div className="row small-text study-range" role="group" aria-label={r.label}>
      <span className="muted">{r.label}</span>
      {STUDY_RANGES.map((k) => (
        <button key={k} className={value === k ? 'chip on' : 'chip'} aria-pressed={value === k} onClick={() => repo.setSetting('studyRange', k)}>
          {r[k]}
        </button>
      ))}
    </div>
  )
}

export default function StudentsScreen() {
  const { id } = useParams()
  return id ? <SubjectPage id={id} /> : <Overview />
}

// ---------- overview ----------

function Overview() {
  const { t, date } = useI18n()
  const s = t.students
  const navigate = useNavigate()
  const { subjects, topics, exams, tasks, sessions, logs, today, inWeek, range, inRange, cycle, week } = useStudyData()
  const goal = useLive(async () => (await repo.getSetting('gradeGoal')) ?? DEFAULT_GRADE_GOAL, [], DEFAULT_GRADE_GOAL)
  const [showArchived, setShowArchived] = useState(false)
  const [params] = useSearchParams()
  const tab = studiesTab(params.get('tab'))

  const active = subjects.filter((x) => !x.archived)
  const archived = subjects.filter((x) => x.archived)
  const avgOf = (id: string) => subjectGrades(exams.filter((e) => e.subject_id === id)).average
  const overall = overallAverage(active.map((x) => avgOf(x.id)))
  const rangeHours = active.reduce((sum, x) => sum + studyHours(x.id, tasks, sessions, inRange, logs), 0)
  // Sit-down exams only: class works have their own card below.
  const upcoming = examDates(exams.filter((e) => !isClassWork(e) && active.some((x) => x.id === e.subject_id))).filter(
    (d) => d.date >= today && d.date <= addDays(today, UPCOMING_DAYS),
  )
  const indexOf = (x: Subject) => subjects.indexOf(x)

  const add = async () => {
    const created = await repo.createSubject(s.newSubjectName)
    navigate(`/students/${created.id}`)
  }

  return (
    <section className="stack students">
      <div className="row spread">
        <div>
          <h1>{s.title}</h1>
          <p className="muted" style={{ margin: 0 }}>
            {s.intro}
          </p>
        </div>
        <button className="btn primary" onClick={add}>
          {s.newSubject}
        </button>
      </div>

      <StudiesTabs />
      {tab === 'period' ? (
        <ExamPeriodTab />
      ) : tab === 'progress' ? (
        <ProgressTab />
      ) : (
        <>
      <StudyRangePicker value={range} />

      <div className="study-kpis">
        <div className="card kpi">
          <span className="muted small-text">{s.overall}</span>
          <span className={`kpi-value ${overall === null ? 'muted' : overall >= goal ? 'good' : 'bad'}`}>{fmtGrade(overall)}</span>
          <label className="row small-text muted">
            {s.goal}
            <NumberField className="num small" step={0.1} min={0} max={10} value={goal} onChange={(v) => v !== null && repo.setSetting('gradeGoal', v)} />
          </label>
        </div>
        <div className="card kpi">
          <span className="muted small-text">{s.hoursIn[range]}</span>
          <span className="kpi-value">{formatHours(rangeHours)}</span>
        </div>
        <div className="card kpi grow-2">
          <span className="muted small-text">{s.upcoming}</span>
          {upcoming.length === 0 ? (
            <span className="muted">{s.noUpcoming}</span>
          ) : (
            <ul className="upcoming">
              {upcoming.slice(0, 4).map((d) => {
                const e = d.exam
                const subj = subjects.find((x) => x.id === e.subject_id)!
                const days = Math.round((Date.parse(d.date) - Date.parse(today)) / 86400000)
                return (
                  <li key={`${e.id}:${d.deliverable?.id ?? ''}`}>
                    <span className="dot-color" style={{ background: subjectColor(subj, indexOf(subj)) }} />
                    <Link to={`/students/${subj.id}`}>{subj.name}</Link> · {examLabel(e, d.deliverable, s.kinds[e.kind])}{' '}
                    <span className={days <= 3 ? 'bad' : days <= 7 ? 'warn' : 'muted'}>
                      · {date(d.date)} ({days === 0 ? t.day.today : days === 1 ? t.day.tomorrow : t.day.inDays(days)})
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      {active.length > 0 && <ClassWorksCard />}
      {active.length > 0 && cycle && <SubjectWeekHours cycle={cycle} week={week} canChangeWeek />}

      {active.length === 0 ? (
        <p className="note">{s.empty}</p>
      ) : (
        <div className="subject-grid">
          {active.map((x) => (
            <SubjectCard
              key={x.id}
              subject={x}
              color={subjectColor(x, indexOf(x))}
              exams={exams.filter((e) => e.subject_id === x.id)}
              topics={topics.filter((tp) => tp.subject_id === x.id)}
              hoursWeek={studyHours(x.id, tasks, sessions, inWeek, logs)}
              hours={studyHours(x.id, tasks, sessions, inRange, logs)}
              range={range}
              today={today}
            />
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <details open={showArchived} onToggle={(e) => setShowArchived((e.target as HTMLDetailsElement).open)}>
          <summary className="muted">{s.showArchived(archived.length)}</summary>
          <ul className="archived-list">
            {archived.map((x) => (
              <li key={x.id}>
                <Link to={`/students/${x.id}`}>{x.name}</Link>
              </li>
            ))}
          </ul>
        </details>
      )}
        </>
      )}
    </section>
  )
}

const studiesTab = (v: string | null): 'subjects' | 'progress' | 'period' => (v === 'period' || v === 'progress' ? v : 'subjects')

/**
 * Estudios → Progreso: every subject's progress map, ordered by exam date
 * (the nearest one open), with a summary row per subject on top.
 */
function ProgressTab() {
  const { t } = useI18n()
  const m = t.students.map
  const { subjects, topics, exams, tasks, sessions, logs, today } = useStudyData()
  const period = useLive(async () => (await repo.getSetting('examPeriod')) ?? null, [], null)
  const active = subjects.filter((x) => !x.archived)
  const examOf = new Map(active.map((x) => [x.id, nextStudyExam(exams, x.id, today)]))
  const ordered = [...active].sort((a, b) => (examOf.get(a.id)?.date ?? '9999').localeCompare(examOf.get(b.id)?.date ?? '9999') || a.sort_order - b.sort_order)
  const [open, setOpen] = useState<Set<string> | null>(null)
  const isOpen = (id: string) => (open ? open.has(id) : id === ordered[0]?.id)
  const toggle = (id: string, on: boolean) => {
    const next = new Set(open ?? (ordered[0] ? [ordered[0].id] : []))
    if (on) next.add(id)
    else next.delete(id)
    setOpen(next)
  }
  const jump = (id: string) => {
    toggle(id, true)
    setTimeout(() => document.getElementById(`map-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
  }
  if (ordered.length === 0) return <p className="muted">{s_noSubjects(t)}</p>
  const data = ordered.map((x) => {
    const mineTopics = topics.filter((tp) => tp.subject_id === x.id)
    const mineExams = exams.filter((e) => e.subject_id === x.id)
    const p = subjectProgress(mineTopics, phasesOf(x))
    const exam = examOf.get(x.id) ?? null
    const pc = exam ? pace({ expected: p.hoursExpected, done: p.hoursDone, period, today, ready: readyDate(exam) }) : null
    // Against what was expected, ALL hours count, whatever "Ver horas" says.
    const logged = mapLoggedHours(studyBreakdown(x.id, mineTopics, mineExams, tasks, sessions, logs, ALL_TIME), mineExams)
    return { subject: x, topics: mineTopics, exams: mineExams, p, exam, pc, logged, color: subjectColor(x, subjects.indexOf(x)) }
  })
  return (
    <div className="stack">
      <div className="card stack-tight">
        <h2>{m.summary}</h2>
        <ul className="map-summary">
          {data.map((d) => (
            <li key={d.subject.id}>
              <button type="button" className="map-summary-row" onClick={() => jump(d.subject.id)}>
                <span className="map-summary-name">
                  <span className="dot-color" style={{ background: d.color }} /> {d.subject.name}
                </span>
                <span className="bar map-summary-bar" aria-hidden>
                  <span style={{ width: `${Math.round(d.p.pct * 100)}%`, background: d.color }} />
                </span>
                <strong className="map-summary-pct">{formatPct(d.p.pct)}</strong>
                <span className={`small-text map-summary-pace${d.pc ? ` pace-${d.pc.status}` : ' muted'}`}>
                  {d.pc ? (d.pc.status === 'onTrack' ? m.onTrack : d.pc.status === 'ahead' ? m.ahead(formatHours(d.pc.diff)) : m.behind(formatHours(-d.pc.diff))) : '–'}
                </span>
                <span className="small-text muted map-summary-days">{d.exam ? m.readyShort(daysToReady(d.exam, today)) : m.noExam}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {data.map((d) => (
        <details key={d.subject.id} id={`map-${d.subject.id}`} className="card stack map-subject" open={isOpen(d.subject.id)} onToggle={(e) => (e.currentTarget.open !== isOpen(d.subject.id) ? toggle(d.subject.id, e.currentTarget.open) : undefined)}>
          <summary>
            <h2>
              <span className="dot-color" style={{ background: d.color }} /> {d.subject.name} <span className="muted small-text">· {formatPct(d.p.pct)}</span>
            </h2>
          </summary>
          <Link className="small-text" to={`/students/${d.subject.id}`}>
            {m.openSubject}
          </Link>
          <ProgressHeader subject={d.subject} topics={d.topics} exams={d.exams} period={period} logged={d.logged} color={d.color} today={today} />
          {phasesOf(d.subject).length === 0 ? (
            <p className="muted">{m.noPhases}</p>
          ) : d.topics.length === 0 ? (
            <p className="muted">{m.noTopics}</p>
          ) : (
            <ProgressGrid subject={d.subject} topics={d.topics} exams={d.exams} period={period} logged={d.logged} color={d.color} today={today} />
          )}
        </details>
      ))}
    </div>
  )
}

const s_noSubjects = (t: ReturnType<typeof useI18n>['t']) => t.students.map.noSubjects

/** "Subjects | Progress | Exam period" switch at the top of the Students tab. */
function StudiesTabs() {
  const { t } = useI18n()
  const [params, setParams] = useSearchParams()
  const tab = studiesTab(params.get('tab'))
  return (
    <div className="seg studies-tabs" role="tablist">
      {(['subjects', 'progress', 'period'] as const).map((k) => (
        <button key={k} role="tab" className={tab === k ? 'on' : undefined} aria-selected={tab === k} onClick={() => setParams(k === 'subjects' ? {} : { tab: k })}>
          {t.students.tabs[k]}
        </button>
      ))}
    </div>
  )
}

function SubjectCard({
  subject,
  color,
  exams,
  topics,
  hoursWeek,
  hours,
  range,
  today,
}: {
  subject: Subject
  color: string
  exams: Exam[]
  topics: Topic[]
  hoursWeek: number
  /** Hours in the period chosen at the top. */
  hours: number
  range: StudyRangeKind
  today: string
}) {
  const { t } = useI18n()
  const s = t.students
  const next = nextExam(exams, today)
  const avg = subjectGrades(exams).average
  const hard = difficultTopics(topics).length
  const weak = topics.reduce((n, x) => n + openWeakPoints(x), 0)
  const target = subject.weekly_hours_target
  const pct = target ? Math.min(1, hoursWeek / target) : 0
  return (
    <Link to={`/students/${subject.id}`} className="card subject-card" style={{ borderTopColor: color }}>
      <strong className="subject-name">{subject.name}</strong>
      <span className={next ? (next.daysLeft <= 7 ? 'bad small-text' : 'small-text') : 'muted small-text'}>
        📅 {next ? `${s.nextExam(next.daysLeft)} · ${examLabel(next.exam, next.deliverable, s.kinds[next.exam.kind])}` : s.noExams}
      </span>
      <div>
        {range === 'week' ? (
          <>
            <div className="mini-bar">
              <div style={{ width: `${pct * 100}%`, background: color }} />
            </div>
            <span className="muted small-text">⏱ {s.hoursOf(formatHours(hoursWeek), target ? formatHours(target) : null)}</span>
          </>
        ) : (
          <span className="muted small-text">⏱ {formatHours(hours)} {s.inRange[range]}</span>
        )}
      </div>
      <div className="row spread small-text">
        <span>
          {s.average}: <strong>{avg === null ? s.noGrades : fmtGrade(avg)}</strong>
        </span>
        {hard > 0 && <span className="warn">⚠ {s.difficult(hard)}</span>}
        {weak > 0 && <span className="warn">{s.weak.short(weak)}</span>}
      </div>
    </Link>
  )
}

// ---------- one subject ----------

function SubjectPage({ id }: { id: string }) {
  const { t } = useI18n()
  const s = t.students
  const navigate = useNavigate()
  const { subjects, topics, exams, tasks, sessions, logs, cycle, today, week, inWeek, range, inRange } = useStudyData()
  const subject = subjects.find((x) => x.id === id)
  const period = useLive(async () => (await repo.getSetting('examPeriod')) ?? null, [], null)
  if (subjects.length > 0 && !subject) {
    return (
      <section className="stack">
        <Link to="/students">{s.back}</Link>
        <p className="muted">{s.notFound}</p>
      </section>
    )
  }
  if (!subject) return null

  const index = subjects.indexOf(subject)
  const color = subjectColor(subject, index)
  const mine = exams.filter((e) => e.subject_id === id)
  const myTopics = topics.filter((x) => x.subject_id === id)
  const grades = subjectGrades(mine)
  const next = nextExam(mine, today)
  const hoursWeek = studyHours(id, tasks, sessions, inWeek, logs)
  const hoursRange = studyHours(id, tasks, sessions, inRange, logs)
  const breakdown = studyBreakdown(id, myTopics, mine, tasks, sessions, logs, inRange)
  // Hours against the estimates (progress map, each topic): always ALL of them.
  const breakdownAll = studyBreakdown(id, myTopics, mine, tasks, sessions, logs, ALL_TIME)
  const entries = studyEntries(id, myTopics, mine, tasks, sessions, logs, inRange)
  const save = (changes: Partial<Subject>) => repo.updateSubject(id, changes)

  const remove = async () => {
    if (!confirm(s.confirmDelete(subject.name))) return
    await repo.deleteSubject(id)
    navigate('/students')
  }

  return (
    <section className="stack students subject-page">
      <Link to="/students" className="small-text">
        {s.back}
      </Link>
      <div className="card stack subject-head" style={{ borderTopColor: color }}>
        <div className="row spread">
          <TextField className="goal-name grow" ariaLabel={s.title} value={subject.name} required onSave={(name) => save({ name })} />
          <div className="row">
            <button className="btn" onClick={() => save({ archived: !subject.archived })}>
              {subject.archived ? s.unarchive : s.archive}
            </button>
            <button className="link danger" onClick={remove}>
              {s.deleteSubject}
            </button>
          </div>
        </div>
        <div className="row small-text">
          <span className="muted">{s.color}</span>
          <ColorPicker value={subject.color} auto={goalColor(index)} label={s.color} autoLabel={s.autoColor} onChange={(c) => save({ color: c })} />
        </div>
      </div>

      <StudyRangePicker value={range} />

      <div className="study-kpis">
        <div className="card kpi">
          <span className="muted small-text">{s.hoursIn[range]}</span>
          <span className="kpi-value">{formatHours(hoursRange)}</span>
          {range !== 'week' && <span className="muted small-text">{s.hoursOf(formatHours(hoursWeek), subject.weekly_hours_target ? formatHours(subject.weekly_hours_target) : null)}</span>}
        </div>
        <div className="card kpi">
          <span className="muted small-text">{s.stats.target}</span>
          <NumberField className="num" value={subject.weekly_hours_target} placeholder="–" onChange={(v) => save({ weekly_hours_target: v })} />
          {range === 'week' && subject.weekly_hours_target ? (
            <span className="muted small-text">{formatPct(Math.min(1, hoursWeek / subject.weekly_hours_target))}</span>
          ) : null}
        </div>
        <div className="card kpi">
          <span className="muted small-text">{s.stats.average}</span>
          <span className="kpi-value">{fmtGrade(grades.average)}</span>
          {grades.totalWeight > 0 && <span className="muted small-text">{s.stats.graded(grades.gradedWeight, grades.totalWeight)}</span>}
        </div>
        <div className="card kpi">
          <span className="muted small-text">{s.exams}</span>
          <span className={`kpi-value small ${next && next.daysLeft <= 7 ? 'bad' : ''}`}>{next ? s.nextExam(next.daysLeft) : s.noExams}</span>
        </div>
      </div>

      <div className="card stack">
        <h2>{s.info}</h2>
        <TextField multiline rows={3} className="textarea" placeholder={s.infoPlaceholder} value={subject.info} onSave={(info) => save({ info })} />
      </div>

      <ExamsCard subjectId={id} exams={mine} today={today} topics={myTopics} phases={phasesOf(subject)} />
      <PhasesCard subject={subject} subjects={subjects} />
      <ProgressMap subject={subject} topics={myTopics} exams={mine} period={period} logged={mapLoggedHours(breakdownAll, mine)} color={color} today={today} />
      <TopicsCard subjectId={id} topics={myTopics} hours={breakdownAll.topics} phases={phasesOf(subject)} />
      <HoursCard
        subjectId={id}
        topics={myTopics}
        exams={mine}
        breakdown={breakdown}
        entries={entries}
        logs={logs.filter((l) => l.subject_id === id)}
        today={today}
        color={color}
        range={range}
      />
      {cycle && <StudyTasksCard subjectId={id} cycle={cycle} week={week} tasks={tasks.filter((x) => x.subject_id === id && (inWeek.task?.(x) ?? true))} />}
      <p className="muted small-text">{s.hoursHint}</p>
    </section>
  )
}

// ---------- exams ----------

function ExamsCard({ subjectId, exams, today, topics, phases }: { subjectId: string; exams: Exam[]; today: string; topics: Topic[]; phases: StudyPhase[] }) {
  const { t } = useI18n()
  const s = t.students
  const add = () => repo.createExam({ subject_id: subjectId, kind: 'final', title: '', date: today, start_time: null, weight: null, grade: null, notes: '' })
  return (
    <div className="card stack">
      <div className="row spread">
        <h2>{s.exams}</h2>
        <button className="btn" onClick={add}>
          {s.addExam}
        </button>
      </div>
      {exams.length > 0 && (
        <div className="table-scroll">
          <table className="data-table exams-table">
            <thead>
              <tr>
                <th>{s.kind}</th>
                <th>{s.examTitle}</th>
                <th>{s.date}</th>
                <th>{s.time}</th>
                <th className="num-col" title={s.durationHint}>{s.duration}</th>
                <th className="num-col">{s.weight}</th>
                <th className="num-col">{s.grade}</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {exams.map((e) => (
                <ExamRow key={e.id} exam={e} past={e.date < today} topics={topics} phases={phases} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function ExamRow({ exam, past, topics, phases }: { exam: Exam; past: boolean; topics: Topic[]; phases: StudyPhase[] }) {
  const { t } = useI18n()
  const s = t.students
  const save = (changes: Partial<repo.NewExam>) => repo.updateExam(exam.id, changes)
  const list = exam.deliverables ?? []
  const setList = (deliverables: Deliverable[]) => save({ deliverables })
  const change = (id: string, patch: Partial<Deliverable>) => setList(list.map((d) => (d.id === id ? { ...d, ...patch } : d)))
  return (
    <Fragment>
      <tr className={past ? 'past-exam' : undefined}>
        <td>
          <select value={exam.kind} onChange={(e) => save({ kind: e.target.value as ExamKind })}>
            {EXAM_KINDS.map((k) => (
              <option key={k} value={k}>
                {s.kinds[k]}
              </option>
            ))}
          </select>
        </td>
        <td>
          <TextField ariaLabel={s.examTitle} placeholder={s.kinds[exam.kind]} value={exam.title} onSave={(title) => save({ title })} />
        </td>
        <td>
          <DateInput value={exam.date} onChange={(v) => v && save({ date: v })} />
        </td>
        <td>
          <TimeInput value={exam.start_time ?? ''} onChange={(v) => save({ start_time: v || null })} />
        </td>
        <td className="num-col">
          <MinutesField hours={exam.duration_hours} placeholder="60" ariaLabel={s.duration} onChange={(h) => save({ duration_hours: h })} />
        </td>
        <td className="num-col">
          <NumberField className="num small" step={5} max={100} value={exam.weight} placeholder="–" onChange={(v) => save({ weight: v })} />
        </td>
        <td className="num-col">
          <NumberField
            className="num small"
            step={0.1}
            max={10}
            value={exam.grade}
            placeholder="–"
            onChange={(v) => save({ grade: v === null ? null : Math.min(10, v) })}
          />
        </td>
        <td>
          <button className="link danger" aria-label={t.common.delete} onClick={() => confirm(s.confirmDeleteExam) && repo.deleteExam(exam.id)}>
            ✕
          </button>
        </td>
      </tr>
      {isStudyExam(exam) && !past && (
        <tr className="deliverables-row">
          <td colSpan={8}>
            <ExamStudy exam={exam} topics={topics} phases={phases} />
          </td>
        </tr>
      )}
      {hasDeliverables(exam.kind) && (
        <tr className="deliverables-row">
          <td colSpan={8}>
            <div className="deliverables stack-tight">
              <span className="small-text">
                <strong>{s.deliverables}</strong> <span className="muted">· {s.deliverablesHint}</span>
              </span>
              {[...list]
                .sort((a, b) => a.date.localeCompare(b.date))
                .map((d) => (
                  <div key={d.id} className="row deliverable">
                    <span aria-hidden>↳</span>
                    <TextField
                      ariaLabel={s.deliverableTitle}
                      placeholder={s.deliverablePlaceholder}
                      value={d.title}
                      onSave={(title) => change(d.id, { title })}
                    />
                    <DateInput aria-label={s.date} value={d.date} onChange={(v) => v && change(d.id, { date: v })} />
                    <TimeInput
                      aria-label={s.time}
                      value={d.start_time ?? ''}
                      onChange={(v) => change(d.id, { start_time: v || null })}
                    />
                    <MinutesField hours={d.duration_hours} placeholder="60" ariaLabel={s.duration} onChange={(h) => change(d.id, { duration_hours: h })} />
                    <span className="muted small-text">min</span>
                    <button
                      className="link danger"
                      aria-label={t.common.delete}
                      onClick={() => confirm(s.confirmDeleteDeliverable) && setList(list.filter((x) => x.id !== d.id))}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              <div>
                <button className="link" onClick={() => setList([...list, { id: repo.newId(), title: '', date: exam.date, start_time: null }])}>
                  {s.addDeliverable}
                </button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </Fragment>
  )
}

/** An exam's study plan: ready N days before, the topics it covers, hours left and weak points. */
function ExamStudy({ exam, topics, phases }: { exam: Exam; topics: Topic[]; phases: StudyPhase[] }) {
  const { t, date } = useI18n()
  const s = t.students
  const p = s.plan
  const [open, setOpen] = useState(false)
  const covered = examTopics(exam, topics)
  const all = covered.length === topics.length
  const left = covered.reduce((n, x) => n + (topicHoursLeft(x, phases) ?? 0), 0)
  const noEstimate = covered.filter((x) => topicEstimate(x, phases) === null && topicDone(x, phases) < 1).length
  const weak = covered.reduce((n, x) => n + openWeakPoints(x), 0)
  const ids = new Set(covered.map((x) => x.id))
  const toggle = (id: string) => {
    const next = new Set(ids)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    // All of them again = "all" (so new topics enter too).
    void repo.updateExam(exam.id, { topic_ids: next.size === topics.length ? null : topics.filter((x) => next.has(x.id)).map((x) => x.id) })
  }
  return (
    <div className="exam-study stack-tight small-text">
      <div className="row">
        <label className="row">
          <span className="muted">{p.ready}</span>
          <NumberField
            className="num small"
            value={exam.ready_days_before ?? DEFAULT_READY_DAYS}
            ariaLabel={`${p.ready} · ${p.readyDays}`}
            onChange={(v) => repo.updateExam(exam.id, { ready_days_before: v === null ? null : Math.round(v) })}
          />
          <span className="muted">
            {p.readyDays} {p.readyOn(date(readyDate(exam)))}
          </span>
        </label>
        {topics.length > 0 && (
          <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>
            {all ? p.topicsAll(topics.length) : p.topicsSome(covered.length, topics.length)} {open ? '▴' : '▾'}
          </button>
        )}
        {left > 0 && <span>⏳ {p.left(formatHours(left))}</span>}
        {noEstimate > 0 && <span className="warn">{p.noEstimate(noEstimate)}</span>}
        {weak > 0 && <span className="warn">{s.weak.short(weak)}</span>}
      </div>
      {open && (
        <div className="stack-tight">
          <span className="muted">{p.topicsHint}</span>
          <div className="row phase-ticks">
            {topics.map((x) => (
              <label key={x.id} className="row">
                <input type="checkbox" checked={ids.has(x.id)} onChange={() => toggle(x.id)} />
                {x.name}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ---------- topics ----------

function TopicsCard({ subjectId, topics, hours, phases }: { subjectId: string; topics: Topic[]; hours: Map<string, number>; phases: StudyPhase[] }) {
  const { t } = useI18n()
  const s = t.students
  const [name, setName] = useState('')
  const [onlyHard, setOnlyHard] = useState(false)
  const shown = onlyHard ? topics.filter((x) => x.difficult) : topics
  // With phases: the average of the topics' progress; without, the share mastered.
  const progress = phases.length ? (topics.length ? topics.reduce((n, x) => n + topicDone(x, phases), 0) / topics.length : null) : topicProgress(topics)
  const weak = topics.reduce((n, x) => n + openWeakPoints(x), 0)

  const add = (e: React.FormEvent) => {
    e.preventDefault()
    if (!name.trim()) return
    void repo.createTopic(subjectId, name.trim())
    setName('')
  }

  return (
    <div className="card stack">
      <div className="row spread">
        <h2>
          {s.topics} {progress !== null && <span className="muted small-text">· {phases.length ? s.phases.done(formatPct(progress)) : s.progress(formatPct(progress))}</span>}
          {weak > 0 && <span className="warn small-text"> · {s.weak.count(weak)}</span>}
        </h2>
        <label className="row small-text">
          <input type="checkbox" checked={onlyHard} onChange={(e) => setOnlyHard(e.target.checked)} />
          {s.onlyDifficult}
        </label>
      </div>
      <form onSubmit={add}>
        <input className="grow" style={{ width: '100%' }} placeholder={s.topicPlaceholder} value={name} onChange={(e) => setName(e.target.value)} />
      </form>
      {shown.length === 0 ? (
        <p className="muted">{s.noTopics}</p>
      ) : (
        <ul className="topic-list">
          {shown.map((x) => (
            <TopicRow key={x.id} topic={x} hours={hours.get(x.id) ?? 0} phases={phases} first={x.id === topics[0]?.id} last={x.id === topics[topics.length - 1]?.id} />
          ))}
        </ul>
      )}
    </div>
  )
}

function TopicRow({ topic, hours, phases, first, last }: { topic: Topic; hours: number; phases: StudyPhase[]; first: boolean; last: boolean }) {
  const { t } = useI18n()
  const s = t.students
  const [open, setOpen] = useState(topic.notes !== '')
  const [weakOpen, setWeakOpen] = useState(false)
  const [phasesOpen, setPhasesOpen] = useState(false)
  const weak = openWeakPoints(topic)
  const save = (changes: Partial<Topic>) => repo.updateTopic(topic.id, changes)
  const statuses: TopicStatus[] = ['todo', 'progress', 'mastered']
  return (
    <li className={`topic-row status-${topic.status}${topic.difficult ? ' hard' : ''}`}>
      <div className="row spread">
        <TextField className="topic-name grow" ariaLabel={s.topics} value={topic.name} required onSave={(name) => save({ name })} />
        <div className="row">
          {phases.length ? (
            <span className="muted small-text">{s.phases.done(formatPct(topicDone(topic, phases)))}</span>
          ) : (
            <div className="seg">
              {statuses.map((st) => (
                <button key={st} className={topic.status === st ? 'on' : undefined} aria-pressed={topic.status === st} onClick={() => save({ status: st })}>
                  {s.topicStatus[st]}
                </button>
              ))}
            </div>
          )}
          <button
            className={topic.difficult ? 'chip small hard on' : 'chip small hard'}
            aria-pressed={topic.difficult}
            onClick={() => save({ difficult: !topic.difficult })}
          >
            ⚠ {s.difficultFlag}
          </button>
          <button className={weak > 0 ? 'link small-text warn' : 'link small-text'} aria-expanded={weakOpen} title={s.weak.title} onClick={() => setWeakOpen(!weakOpen)}>
            {weak > 0 ? s.weak.short(weak) : `🔎 ${s.weak.title}`}
          </button>
          {phases.length > 0 && (
            <button className="link small-text" aria-expanded={phasesOpen} title={s.phases.details} aria-label={s.phases.details} onClick={() => setPhasesOpen(!phasesOpen)}>
              ⏱ {s.phases.detailsShort}
            </button>
          )}
          <button className="link small-text" onClick={() => setOpen(!open)}>
            📝 {s.notes}
          </button>
          <button className="link" aria-label={s.topicUp(topic.name)} title={s.topicUp(topic.name)} disabled={first} onClick={() => repo.moveTopic(topic.id, -1)}>
            ↑
          </button>
          <button className="link" aria-label={s.topicDown(topic.name)} title={s.topicDown(topic.name)} disabled={last} onClick={() => repo.moveTopic(topic.id, 1)}>
            ↓
          </button>
          <button className="link danger" aria-label={t.common.delete} onClick={() => confirm(s.confirmDeleteTopic(topic.name)) && repo.deleteTopic(topic.id)}>
            ✕
          </button>
        </div>
      </div>
      {phases.length > 0 && <PhaseTicks topic={topic} phases={phases} />}
      {phasesOpen && <PhaseDetails topic={topic} phases={phases} />}
      <TopicHours topic={topic} phases={phases} logged={hours} />
      {weakOpen && <WeakPoints topic={topic} />}
      {open && <TextField multiline rows={2} className="textarea" placeholder={s.notesPlaceholder} value={topic.notes} onSave={(notes) => save({ notes })} />}
    </li>
  )
}

/** Estimated hours of a topic, what is left and what is already logged. */
function TopicHours({ topic, phases, logged }: { topic: Topic; phases: StudyPhase[]; logged: number }) {
  const { t } = useI18n()
  const p = t.students.plan
  const left = topicHoursLeft(topic, phases)
  const est = topicEstimate(topic, phases)
  const byPhases = hasPhaseHours(topic, phases)
  return (
    <div className="row small-text topic-hours">
      {byPhases ? (
        <span title={p.estimatedHint}>
          <span className="muted">{p.estimated}</span> {formatHours(est ?? 0)} <span className="muted">({p.byPhases})</span>
        </span>
      ) : (
        <label className="row" title={p.estimatedHint}>
          <span className="muted">{p.estimated}</span>
          <NumberField className="num small" value={est} placeholder="–" ariaLabel={`${p.estimated} · ${topic.name}`} onChange={(v) => repo.updateTopic(topic.id, { estimated_hours: v })} />
          <span className="muted">h</span>
        </label>
      )}
      {left !== null && <span>⏳ {p.left(formatHours(left))}</span>}
      <span className={est !== null && logged > est ? 'warn' : 'muted'}>
        · {p.logged(formatHours(logged))}
        {est !== null && logged > est ? ` (${p.over})` : ''}
      </span>
    </div>
  )
}

// ---------- hours by topic / exam, and time logged by hand ----------

function HoursCard({
  subjectId,
  topics,
  exams,
  breakdown,
  entries,
  logs,
  today,
  color,
  range,
}: {
  range: StudyRangeKind
  subjectId: string
  topics: Topic[]
  exams: Exam[]
  breakdown: StudyBreakdown
  /** The pieces behind each line (to move them to another topic or exam). */
  entries: Map<string, StudyPiece[]>
  logs: StudyLog[]
  today: string
  color: string
}) {
  const { t, date } = useI18n()
  const s = t.students
  const [open, setOpen] = useState(false)
  const [day, setDay] = useState(today)
  const [hours, setHours] = useState<number | null>(null)
  const [target, setTarget] = useState<StudyTarget>({ topic_id: null, exam_id: null })
  const [note, setNote] = useState('')
  const [error, setError] = useState('')
  // The line whose pieces are shown (to change what they were for).
  const [openRow, setOpenRow] = useState<string | null>(null)

  // One line per topic / exam with hours, plus "subject in general"; most hours first.
  const rows = [
    ...topics.filter((x) => breakdown.topics.has(x.id)).map((x) => ({ key: x.id, label: x.name, hours: breakdown.topics.get(x.id)! })),
    ...exams.filter((x) => breakdown.exams.has(x.id)).map((x) => ({ key: x.id, label: `📅 ${x.title || s.kinds[x.kind]}`, hours: breakdown.exams.get(x.id)! })),
    ...(breakdown.general > 0 ? [{ key: 'general', label: s.general, hours: breakdown.general }] : []),
  ].sort((a, b) => b.hours - a.hours)
  const max = Math.max(0, ...rows.map((r) => r.hours))
  const labelOf = (l: StudyLog) => {
    const tp = l.topic_id ? topics.find((x) => x.id === l.topic_id) : undefined
    const ex = l.exam_id ? exams.find((x) => x.id === l.exam_id) : undefined
    return tp ? tp.name : ex ? ex.title || s.kinds[ex.kind] : s.general
  }

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (hours === null || hours <= 0) return setError(s.needHours)
    await repo.createStudyLog({ subject_id: subjectId, ...target, date: day, hours, note: note.trim() })
    setHours(null)
    setNote('')
    setError('')
    setOpen(false)
  }

  return (
    <div className="card stack">
      <div className="row spread">
        <h2>
          {s.byTarget} <span className="muted small-text">· {s.range[range]}</span>
        </h2>
        {!open && (
          <button className="btn" onClick={() => setOpen(true)}>
            {s.logTime}
          </button>
        )}
      </div>
      {open && (
        <form className="log-form stack-tight" onSubmit={save}>
          <div className="row">
            <label className="field">
              <span>{s.date}</span>
              <DateInput value={day} onChange={(v) => v && setDay(v)} />
            </label>
            <label className="field">
              <span>{s.logHours}</span>
              <MinutesField hours={hours} placeholder="90" onChange={setHours} />
            </label>
            <label className="field">
              <span>{s.studyFor}</span>
              <StudyTargetSelect subjectId={subjectId} value={target} onChange={setTarget} />
            </label>
            <label className="field grow">
              <span>{s.logNote}</span>
              <input value={note} placeholder={s.logNotePlaceholder} onChange={(e) => setNote(e.target.value)} />
            </label>
          </div>
          {error && <p className="bad">{error}</p>}
          <div className="row">
            <button className="btn primary" type="submit">
              {t.common.save}
            </button>
            <button className="btn" type="button" onClick={() => setOpen(false)}>
              {t.common.cancel}
            </button>
          </div>
        </form>
      )}
      {rows.length === 0 ? (
        <p className="muted">{s.noHoursYet}</p>
      ) : (
        <ul className="hours-list">
          {rows.map((r) => (
            <li key={r.key} className="hours-row">
              <button
                type="button"
                className="hours-line"
                aria-expanded={openRow === r.key}
                title={s.moveHoursHint}
                onClick={() => setOpenRow(openRow === r.key ? null : r.key)}
              >
                <span className="hours-label">
                  {openRow === r.key ? '▾' : '▸'} {r.label}
                </span>
                <span className="mini-bar hours-bar">
                  <span style={{ width: `${max ? (r.hours / max) * 100 : 0}%`, background: color }} />
                </span>
                <strong className="hours-value">{formatHours(r.hours)}</strong>
              </button>
              {openRow === r.key && (
                <ul className="hours-pieces small-text">
                  {(entries.get(r.key) ?? []).map((p) => (
                    <li key={`${p.source}:${p.id}`}>
                      <span className="grow">
                        {s.pieceSource[p.source]}
                        {p.title ? ` · ${p.title}` : ''}
                        {p.date ? <span className="muted"> · {date(p.date)}</span> : null} · <strong>{formatHours(p.hours)}</strong>
                      </span>
                      <StudyTargetSelect
                        subjectId={subjectId}
                        value={{ topic_id: p.topic_id, exam_id: p.exam_id }}
                        onChange={(target) => repo.setStudyTarget(p.source, p.id, target)}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="muted small-text">{s.byTargetHint}</p>
      {logs.length > 0 && (
        <details>
          <summary className="small-text">
            {s.logged} ({logs.length})
          </summary>
          <ul className="log-list small-text">
            {logs.map((l) => (
              <li key={l.id}>
                {date(l.date)} · <strong>{formatHours(l.hours)}</strong> · {labelOf(l)}
                {l.note && <span className="muted"> · {l.note}</span>}{' '}
                <button className="link danger" aria-label={t.common.delete} onClick={() => confirm(s.confirmDeleteLog) && repo.deleteStudyLog(l.id)}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

// ---------- this week's study tasks ----------

function StudyTasksCard({ subjectId, cycle, week, tasks }: { subjectId: string; cycle: Cycle; week: number; tasks: Task[] }) {
  const { t } = useI18n()
  const s = t.students
  const goals = useGoals(cycle.id)
  const tactics = useTactics(cycle.id)
  const [title, setTitle] = useState('')
  const [tactic, setTactic] = useState<string | null>(null)

  const add = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    void repo.createTask({ cycle_id: cycle.id, week_number: week, title: title.trim(), tactic_id: tactic, subject_id: subjectId })
    setTitle('')
  }

  return (
    <div className="card stack">
      <h2>{s.tasks}</h2>
      <form className="row" onSubmit={add}>
        <input className="grow" placeholder={s.taskPlaceholder} value={title} onChange={(e) => setTitle(e.target.value)} />
        <TacticSelect goals={goals} tactics={tactics} value={tactic} onChange={setTactic} />
      </form>
      {tasks.length === 0 ? (
        <p className="muted">{s.noTasks}</p>
      ) : (
        <ul className="task-list">
          {tasks.map((x) => (
            <TaskRow
              key={x.id}
              task={x}
              readOnly={isBlock(x, tactics)}
              context={tacticLabel(x.tactic_id, goals, tactics, t.common.other)}
              minimum={minimumOf(x.tactic_id, tactics)}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
