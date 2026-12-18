// Progress map of one subject: the header (% done, hours, pace and the
// exam's ready date) and the grid topics × phases. Each cell: tap = next
// state (none → half → done), right click or long press = back. Saved at
// once, with "Deshacer". Logic: logic/progressMap.ts.
import { useEffect, useRef, useState } from 'react'
import * as repo from '../data/repo'
import type { Exam, ExamPeriod, StudyPhase, Subject, Topic } from '../data/types'
import { useI18n } from '../i18n'
import { openWeakPoints, phaseExpected, phaseProgress, phaseState, readyDate, topicDone, type PhaseState } from '../logic/examPlan'
import { formatHours, formatPct } from '../logic/metrics'
import { cellApplies, daysToReady, nextCellState, nextStep, nextStudyExam, pace, subjectProgress } from '../logic/progressMap'
import Modal from './Modal'
import { PhaseDetails, PhaseTicks, WeakPoints } from './StudyPhases'
import TextField from './TextField'

const LONG_PRESS_MS = 500

export interface ProgressMapProps {
  subject: Subject
  /** The subject's topics, in their order. */
  topics: Topic[]
  exams: Exam[]
  period: ExamPeriod | null
  /** Hours really logged for the subject (studyBreakdown). */
  logged: number
  color: string
  today: string
}

/** Header + grid, as on a subject's page. */
export default function ProgressMap(props: ProgressMapProps) {
  const { t } = useI18n()
  const m = t.students.map
  const phases = props.subject.phases ?? []
  return (
    <div className="card stack progress-map-card">
      <h2>{m.title}</h2>
      <ProgressHeader {...props} />
      {phases.length === 0 ? <p className="muted">{m.noPhases}</p> : props.topics.length === 0 ? <p className="muted">{m.noTopics}</p> : <ProgressGrid {...props} />}
    </div>
  )
}

/** % done, hours done / expected (and logged), pace, exam date and days to "ready". */
export function ProgressHeader({ subject, topics, exams, period, logged, today }: ProgressMapProps) {
  const { t, date } = useI18n()
  const m = t.students.map
  const phases = subject.phases ?? []
  const p = subjectProgress(topics, phases)
  const exam = nextStudyExam(exams, subject.id, today)
  const pc = exam ? pace({ expected: p.hoursExpected, done: p.hoursDone, period, today, ready: readyDate(exam) }) : null
  const days = exam ? daysToReady(exam, today) : null
  return (
    <div className="stack-tight">
      <div className="map-kpis">
        <div className="map-kpi">
          <span className="muted small-text">{m.done}</span>
          <span className="kpi-value">{formatPct(p.pct)}</span>
        </div>
        <div className="map-kpi">
          <span className="muted small-text">{m.hours}</span>
          <span className="kpi-value">
            {formatHours(p.hoursDone)} <span className="muted small-text">/ {formatHours(p.hoursExpected)}</span>
          </span>
          <span className={logged > p.hoursDone + 0.05 ? 'small-text' : 'muted small-text'}>{m.logged(formatHours(logged))}</span>
        </div>
        {pc && (
          <div className="map-kpi">
            <span className="muted small-text">{m.pace}</span>
            <span className={`kpi-value small pace-${pc.status}`}>
              {pc.status === 'onTrack' ? m.onTrack : pc.status === 'ahead' ? m.ahead(formatHours(pc.diff)) : m.behind(formatHours(-pc.diff))}
            </span>
            <span className="muted small-text">{m.should(formatHours(pc.should))}</span>
          </div>
        )}
      </div>
      {exam && days !== null && (
        <p className="small-text">
          📖 {t.students.kinds[exam.kind]}
          {exam.title ? ` · ${exam.title}` : ''} · {date(exam.date)} ·{' '}
          <span className={days < 0 ? 'bad' : days <= 7 ? 'warn' : undefined}>{m.readyIn(days, date(readyDate(exam)))}</span>
        </p>
      )}
      {!period?.start && exam && p.hoursExpected > 0 && <p className="muted small-text">{m.noPeriod}</p>}
      {p.missing > 0 && <p className="warn small-text">{t.students.howAmI.missing(p.missing)}</p>}
    </div>
  )
}

/** The grid: topics (rows) × phases (columns). */
export function ProgressGrid({ subject, topics, color }: ProgressMapProps) {
  const { t } = useI18n()
  const m = t.students.map
  const phases: StudyPhase[] = subject.phases ?? []
  const next = nextStep(topics, phases)
  const totals = phaseProgress(topics, phases)
  const [undo, setUndo] = useState<{ topicId: string; phaseId: string; prev: PhaseState; text: string } | null>(null)
  const [panel, setPanel] = useState<string | null>(null)
  const timer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const mark = (topic: Topic, phase: StudyPhase, dir: 1 | -1) => {
    const prev = phaseState(topic, phase.id)
    const to = nextCellState(prev, dir)
    if (to === prev) return
    void repo.setPhaseState(topic.id, phase.id, to)
    window.clearTimeout(timer.current)
    setUndo({ topicId: topic.id, phaseId: phase.id, prev, text: m.marked(topic.name, phase.name, m.states[to]) })
    timer.current = window.setTimeout(() => setUndo(null), 6000)
  }
  const open = topics.find((x) => x.id === panel)

  return (
    <>
      <div className="map-scroll">
        <table className="progress-map">
          <thead>
            <tr>
              <th className="map-topic">{m.topic}</th>
              {phases.map((ph) => (
                <th key={ph.id} title={ph.description ?? undefined}>
                  {ph.name}
                </th>
              ))}
              <th className="num">%</th>
            </tr>
          </thead>
          <tbody>
            {topics.map((tp) => {
              const exp = phaseExpected(tp, phases)
              const weak = openWeakPoints(tp)
              return (
                <tr key={tp.id}>
                  <th className="map-topic" scope="row">
                    <button type="button" className="link map-topic-name" title={m.openTopic} onClick={() => setPanel(tp.id)}>
                      {tp.name}
                    </button>
                  </th>
                  {phases.map((ph) => (
                    <td key={ph.id}>
                      <MapCell
                        topic={tp}
                        phase={ph}
                        expected={exp.get(ph.id) ?? null}
                        color={color}
                        isNext={next?.topicId === tp.id && next.phaseId === ph.id}
                        onMark={(dir) => mark(tp, ph, dir)}
                      />
                    </td>
                  ))}
                  <td className="num map-row-end">
                    <strong>{formatPct(topicDone(tp, phases))}</strong>
                    {weak > 0 && (
                      <span className="bad small-text" title={t.students.weak.title}>
                        {' '}
                        · 🔎 {weak}
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <th className="map-topic">{m.byPhase}</th>
              {totals.rows.map((r) => (
                <td key={r.phase.id} className="map-foot" title={r.expected > 0 ? `${formatHours(r.done)} / ${formatHours(r.expected)}` : undefined}>
                  {fmtCount(r.topicsDone)}/{r.topics}
                  {r.expected > 0 && <span className="muted"> · {formatPct(r.done / r.expected)}</span>}
                </td>
              ))}
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
      <p className="muted small-text">{m.hint}</p>
      {undo && (
        <div className="map-undo" role="status">
          <span>{undo.text}</span>
          <button
            type="button"
            className="link"
            onClick={() => {
              void repo.setPhaseState(undo.topicId, undo.phaseId, undo.prev)
              setUndo(null)
            }}
          >
            {m.undo}
          </button>
        </div>
      )}
      {open && <TopicPanel topic={open} phases={phases} onClose={() => setPanel(null)} />}
    </>
  )
}

const fmtCount = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace('.', ','))

function MapCell({ topic, phase, expected, color, isNext, onMark }: { topic: Topic; phase: StudyPhase; expected: number | null; color: string; isNext: boolean; onMark: (dir: 1 | -1) => void }) {
  const { t } = useI18n()
  const m = t.students.map
  const press = useRef<{ timer?: number; long: boolean }>({ long: false })
  if (!cellApplies(expected)) {
    return (
      <span className="map-cell na" title={m.notApplies} aria-label={`${topic.name} · ${phase.name}: ${m.notApplies}`}>
        –
      </span>
    )
  }
  const state = phaseState(topic, phase.id)
  const note = topic.phase_notes?.[phase.id]
  const style =
    state === 'done'
      ? { background: color, borderColor: color, color: '#fff' }
      : state === 'half'
        ? { background: `color-mix(in srgb, ${color} 40%, transparent)`, borderColor: color }
        : undefined
  return (
    <button
      type="button"
      className={`map-cell ${state}${isNext ? ' next' : ''}`}
      style={style}
      aria-label={`${topic.name} · ${phase.name}: ${m.states[state]}`}
      title={[`${phase.name}: ${m.states[state]}`, note ? `📝 ${note}` : '', m.cellHint].filter(Boolean).join('\n')}
      onClick={() => {
        if (press.current.long) {
          press.current.long = false
          return
        }
        onMark(1)
      }}
      onContextMenu={(e) => {
        e.preventDefault()
        onMark(-1)
      }}
      onPointerDown={(e) => {
        if (e.pointerType !== 'touch') return
        press.current.long = false
        press.current.timer = window.setTimeout(() => {
          press.current.long = true
          onMark(-1)
        }, LONG_PRESS_MS)
      }}
      onPointerUp={() => window.clearTimeout(press.current.timer)}
      onPointerLeave={() => window.clearTimeout(press.current.timer)}
    >
      {isNext && <span className="map-next">{m.next}</span>}
      <span className="map-mark" aria-hidden>
        {state === 'done' ? '✓' : state === 'half' ? '½' : ''}
      </span>
      {expected !== null && <span className="map-hours">{formatHours(expected)}</span>}
      {note && <span className="map-note" aria-hidden />}
    </button>
  )
}

/** A topic's panel: phases (three states), hours and notes per phase, weak points, notes. */
function TopicPanel({ topic, phases, onClose }: { topic: Topic; phases: StudyPhase[]; onClose: () => void }) {
  const { t } = useI18n()
  const s = t.students
  return (
    <Modal title={topic.name} onClose={onClose} wide>
      <PhaseTicks topic={topic} phases={phases} />
      <PhaseDetails topic={topic} phases={phases} />
      <WeakPoints topic={topic} />
      <label className="stack-tight">
        <strong className="small-text">{s.notes}</strong>
        <TextField multiline rows={3} className="textarea" placeholder={s.notesPlaceholder} value={topic.notes} onSave={(notes) => repo.updateTopic(topic.id, { notes })} />
      </label>
    </Modal>
  )
}
