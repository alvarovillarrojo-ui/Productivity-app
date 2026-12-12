// Students → "Exam period": the hours you can study (with your margin), every
// exam by risk (traffic light against its ready date) and this week's
// suggested split, which can become study blocks in the Sunday planner.
// All formulas live in logic/examPlan.ts.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import * as repo from '../data/repo'
import { useActiveCycle, useGoals, useTactics, useWeekTasks } from '../data/hooks'
import type { ExamPeriod } from '../data/types'
import { useI18n } from '../i18n'
import NumberField from '../components/NumberField'
import { DateInput } from '../components/DateTimeInput'
import TacticSelect from '../components/TacticSelect'
import { saveExamPeriod, useExamPlan } from '../components/useExamPlan'
import { byRisk, firstShort, studyBlocksPlanned, studyBlocksToCreate, weekSplit, type ExamRow, type Light } from '../logic/examPlan'
import { formatHours, formatPct } from '../logic/metrics'
import { defaultPlanTarget, type PlanTarget } from '../logic/weekPlan'
import { addDays, mondayOf, weekNumberOf } from '../logic/weeks'

const LIGHT_ICON: Record<Light, string> = { green: '🟢', amber: '🟡', red: '🔴', done: '✅', past: '⏹' }

export default function ExamPeriodTab() {
  const { t } = useI18n()
  const p = t.students.period
  const data = useExamPlan()
  const { period, margin, rows, subjects } = data
  const shown = byRisk(rows.filter((r) => r.light !== 'past'))
  const short = firstShort(rows)
  const nameOf = (id: string) => subjects.find((s) => s.id === id)?.name ?? '?'
  const label = (r: ExamRow) => `${nameOf(r.exam.subject_id)} · ${r.exam.title || t.students.kinds[r.exam.kind]}`

  return (
    <div className="stack exam-period">
      <p className="muted">{p.intro}</p>
      <p className="small-text">
        {margin.source === 'fallback' ? p.marginFallback : margin.execution !== null ? p.marginFrom(formatPct(margin.execution), margin.weeks) : ''} <strong>{p.marginUsed(formatPct(margin.factor))}</strong>
      </p>

      {short && <p className="card bad">🔴 {p.shortBy(formatHours(short.short), label(short))}</p>}

      {shown.length === 0 ? (
        <p className="muted">{p.noExams}</p>
      ) : (
        <ul className="exam-rows">
          {shown.map((r) => (
            <li key={r.exam.id} className={`card exam-row light-${r.light}`}>
              <div className="row spread">
                <Link to={`/students/${r.exam.subject_id}`}>
                  <strong>
                    {LIGHT_ICON[r.light]} {label(r)}
                  </strong>
                </Link>
                <span className="muted small-text">
                  {p.light[r.light]} · {p.readyIn(r.daysToReady)}
                </span>
              </div>
              <div className="exam-nums small-text">
                <span>
                  <span className="muted">{p.left}</span> {formatHours(r.hoursLeft)}
                </span>
                <span>
                  <span className="muted">{p.available}</span> {formatHours(r.available)}
                </span>
                <span>
                  <span className="muted">{p.progress}</span> {r.progress === null ? '–' : formatPct(r.progress)}
                </span>
                <span>
                  <span className="muted">{p.weak}</span> {r.openWeak}
                </span>
                {r.ratio !== null && <span className="muted">{p.ratio(formatPct(r.ratio))}</span>}
              </div>
              {r.missingEstimates > 0 && <span className="warn small-text">{p.noEstimates(r.missingEstimates)}</span>}
              {r.noTopics && r.light !== 'past' && <span className="warn small-text">{p.noTopics}</span>}
            </li>
          ))}
        </ul>
      )}

      <WeekSplitCard {...data} />
      <PeriodSettings period={period} />
      <MarginCard period={period} />
    </div>
  )
}

function PeriodSettings({ period }: { period: ExamPeriod }) {
  const { t, date } = useI18n()
  const p = t.students.period
  const [day, setDay] = useState('')
  const [hours, setHours] = useState<number | null>(0)
  const save = (changes: Partial<ExamPeriod>) => saveExamPeriod(period, changes)
  const exceptions = Object.entries(period.exceptions).sort(([a], [b]) => a.localeCompare(b))
  return (
    <div className="card stack">
      <h2>{p.settings}</h2>
      <div className="row period-fields">
        <label className="field">
          <span>{p.start}</span>
          <DateInput value={period.start ?? ''} onChange={(v) => save({ start: v || null })} />
          <span className="muted small-text">{p.startHint}</span>
        </label>
        <label className="field">
          <span>{p.weekday}</span>
          <NumberField className="num" max={24} value={period.weekday_hours} onChange={(v) => save({ weekday_hours: v ?? 0 })} />
        </label>
        <label className="field">
          <span>{p.weekend}</span>
          <NumberField className="num" max={24} value={period.weekend_hours} onChange={(v) => save({ weekend_hours: v ?? 0 })} />
        </label>
      </div>
      <strong className="small-text">{p.exceptions}</strong>
      <span className="muted small-text">{p.exceptionsHint}</span>
      {exceptions.length === 0 ? (
        <span className="muted small-text">{p.noExceptions}</span>
      ) : (
        <ul className="weak-list">
          {exceptions.map(([d, h]) => (
            <li key={d} className="row small-text">
              <span className="grow">
                {date(d)} · {formatHours(h)}
              </span>
              <button
                className="link danger"
                aria-label={t.common.delete}
                onClick={() => {
                  const next = { ...period.exceptions }
                  delete next[d]
                  void save({ exceptions: next })
                }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          if (!day) return
          void save({ exceptions: { ...period.exceptions, [day]: hours ?? 0 } })
          setDay('')
        }}
      >
        <DateInput value={day} onChange={(v) => setDay(v)} aria-label={p.exceptions} />
        <NumberField className="num small" max={24} value={hours} onChange={setHours} ariaLabel="h" />
        <span className="muted small-text">h</span>
        <button className="btn" type="submit" disabled={!day}>
          {p.addException}
        </button>
      </form>
    </div>
  )
}

function MarginCard({ period }: { period: ExamPeriod }) {
  const { t } = useI18n()
  const p = t.students.period
  const manual = period.margin !== null
  return (
    <div className="row small-text">
      <span className="muted">{p.margin}</span>
      <div className="seg">
        <button className={!manual ? 'on' : undefined} aria-pressed={!manual} onClick={() => saveExamPeriod(period, { margin: null })}>
          {p.marginAuto}
        </button>
        <button className={manual ? 'on' : undefined} aria-pressed={manual} onClick={() => saveExamPeriod(period, { margin: period.margin ?? 0.7 })}>
          {p.marginManual}
        </button>
      </div>
      {manual && (
        <>
          <NumberField className="num small" max={100} value={Math.round((period.margin ?? 0) * 100)} ariaLabel={p.margin} onChange={(v) => saveExamPeriod(period, { margin: v === null ? null : Math.min(100, v) / 100 })} />
          <span className="muted">% · {p.marginLimits}</span>
        </>
      )}
    </div>
  )
}

/** This (or next) week's suggested hours per subject, and the button that makes them study blocks. */
function WeekSplitCard({ rows, period, margin, subjects, today }: ReturnType<typeof useExamPlan>) {
  const { t } = useI18n()
  const p = t.students.period
  const [target, setTarget] = useState<PlanTarget>(defaultPlanTarget(today))
  const [message, setMessage] = useState('')
  // undefined = not chosen yet: a study tactic is picked by its name.
  const [chosenTactic, setTacticId] = useState<string | null | undefined>(undefined)
  const cycle = useActiveCycle() ?? null
  const goals = useGoals(cycle?.id)
  const tactics = useTactics(cycle?.id)
  const tacticId = chosenTactic !== undefined ? chosenTactic : (tactics.find((x) => x.active && /estudi|study|exam/i.test(x.name))?.id ?? null)
  const monday = addDays(mondayOf(today), target === 'next' ? 7 : 0)
  const sunday = addDays(monday, 6)
  const week = cycle ? weekNumberOf(cycle, monday) : 0
  const inCycle = !!cycle && week >= 1 && week <= cycle.length_weeks
  const weekTasks = useWeekTasks(inCycle ? cycle!.id : undefined, week)
  const split = weekSplit(rows, monday, sunday, period, margin.factor, today)
  const planned = studyBlocksPlanned(weekTasks)
  const toCreate = studyBlocksToCreate(split, planned)
  const nameOf = (id: string) => subjects.find((s) => s.id === id)?.name ?? '?'

  const create = async () => {
    if (!cycle || !inCycle) return
    await repo.createTasks(
      toCreate.map((b) => ({
        cycle_id: cycle.id,
        week_number: week,
        title: p.blockTitle(nameOf(b.subject_id)),
        kind: 'block' as const,
        tactic_id: tacticId,
        subject_id: b.subject_id,
        planned_hours: b.hours,
        planned_date: null,
        start_time: null,
      })),
    )
    setMessage(p.created(toCreate.length))
  }

  return (
    <div className="card stack">
      <div className="row spread">
        <h2>{p.split}</h2>
        <div className="seg">
          {(['this', 'next'] as const).map((k) => (
            <button key={k} className={target === k ? 'on' : undefined} aria-pressed={target === k} onClick={() => (setTarget(k), setMessage(''))}>
              {p.splitWeek[k]}
            </button>
          ))}
        </div>
      </div>
      <p className="muted small-text">{p.splitHint}</p>
      {split.size === 0 ? (
        <p className="muted">{p.splitNone}</p>
      ) : (
        <ul className="weak-list">
          {[...split].map(([id, h]) => (
            <li key={id} className="row">
              <span className="grow">{nameOf(id)}</span>
              <strong>{formatHours(h)}</strong>
              {(planned.get(id) ?? 0) > 0 && <span className="muted small-text">{p.planned(formatHours(planned.get(id)!))}</span>}
            </li>
          ))}
        </ul>
      )}
      {split.size > 0 &&
        (!inCycle ? (
          <p className="muted small-text">{p.noCycleWeek}</p>
        ) : toCreate.length === 0 ? (
          <p className="good small-text">{message || p.allCreated}</p>
        ) : (
          <div className="stack-tight">
            <label className="row small-text">
              <span className="muted">{p.tactic}</span>
              <TacticSelect goals={goals} tactics={tactics} value={tacticId} onChange={setTacticId} />
            </label>
            <button className="btn primary" onClick={create}>
              {p.createBlocks(toCreate.length)}
            </button>
            {message && <p className="good small-text">{message}</p>}
          </div>
        ))}
    </div>
  )
}
