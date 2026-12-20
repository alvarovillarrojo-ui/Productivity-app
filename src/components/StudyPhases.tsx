// Exam period pieces of the Students tab: a subject's phases (edit, order,
// weights, description, copy), the phase ticks of a topic, its hours and
// notes per phase, "how am I doing" by phase, and a topic's weak points.
import { useState } from 'react'
import * as repo from '../data/repo'
import type { StudyPhase, Subject, Topic } from '../data/types'
import { useI18n } from '../i18n'
import { phaseProgress, phaseShares, phaseState } from '../logic/examPlan'
import { nextCellState } from '../logic/progressMap'
import { formatHours, formatPct } from '../logic/metrics'
import Modal from './Modal'
import NumberField from './NumberField'
import TextField from './TextField'

const newPhaseId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`)

/** The phases of a subject: add, rename, weight, reorder, delete, or start from the template / another subject. */
export function PhasesCard({ subject, subjects }: { subject: Subject; subjects: Subject[] }) {
  const { t } = useI18n()
  const p = t.students.phases
  const phases = subject.phases ?? []
  const [name, setName] = useState('')
  // The phase whose description is open in a big window.
  const [bigDesc, setBigDesc] = useState<StudyPhase | null>(null)
  const set = (list: StudyPhase[]) => repo.setPhases(subject.id, list)
  const setDesc = (id: string, d: string) => set(phases.map((x) => (x.id === id ? { ...x, description: d.trim() || null } : x)))
  const shares = phaseShares(phases)
  const others = subjects.filter((x) => x.id !== subject.id && (x.phases ?? []).length > 0)

  const move = (i: number, by: number) => {
    const list = [...phases]
    const [item] = list.splice(i, 1)
    list.splice(i + by, 0, item)
    void set(list)
  }

  return (
    <div className="card stack">
      <h2>{p.title}</h2>
      <p className="muted small-text">{phases.length ? p.hint : p.none}</p>
      {phases.length > 0 && (
        <ul className="phase-list">
          {phases.map((ph, i) => (
            <li key={ph.id} className="stack-tight">
              <div className="row">
              <TextField className="grow" ariaLabel={p.name} value={ph.name} required onSave={(n) => set(phases.map((x) => (x.id === ph.id ? { ...x, name: n } : x)))} />
              <label className="row small-text phase-weight">
                <NumberField
                  className="num"
                  value={ph.weight}
                  placeholder={p.auto}
                  ariaLabel={`${p.weight} · ${ph.name}`}
                  onChange={(w) => set(phases.map((x) => (x.id === ph.id ? { ...x, weight: w !== null && w > 0 ? w : null } : x)))}
                />
                <span className="muted">% ({formatPct(shares.get(ph.id) ?? 0)})</span>
              </label>
              <button className="link" aria-label={p.up} title={p.up} disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button className="link" aria-label={p.down} title={p.down} disabled={i === phases.length - 1} onClick={() => move(i, 1)}>
                ↓
              </button>
              <button className="link danger" aria-label={t.common.delete} onClick={() => confirm(p.confirmDelete(ph.name)) && set(phases.filter((x) => x.id !== ph.id))}>
                ✕
              </button>
              </div>
              <div className="phase-note-wrap">
                <TextField
                  multiline
                  rows={4}
                  className="textarea phase-desc phase-note"
                  ariaLabel={`${p.description} · ${ph.name}`}
                  placeholder={p.description}
                  value={ph.description ?? ''}
                  onSave={(d) => setDesc(ph.id, d)}
                />
                <button className="link small-text phase-note-expand" title={p.expandDescHint} onClick={() => setBigDesc(ph)}>
                  ⤢ {p.expand}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {bigDesc && (
        <BigNote
          title={`${p.descriptionTitle} · ${bigDesc.name}`}
          value={bigDesc.description ?? ''}
          onSave={(d) => setDesc(bigDesc.id, d)}
          onClose={() => setBigDesc(null)}
        />
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!name.trim()) return
          void set([...phases, { id: newPhaseId(), name: name.trim(), weight: null }])
          setName('')
        }}
      >
        <input style={{ width: '100%' }} placeholder={p.add} aria-label={p.add} value={name} onChange={(e) => setName(e.target.value)} />
      </form>
      {phases.length === 0 && (
        <div className="row">
          <button className="btn" onClick={() => repo.usePhases(subject.id, null)}>
            {p.useDefault}
          </button>
          {others.length > 0 && (
            <select value="" aria-label={p.copyFrom} onChange={(e) => e.target.value && repo.usePhases(subject.id, others.find((x) => x.id === e.target.value)?.phases ?? null)}>
              <option value="">{p.copyFrom}</option>
              {others.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          )}
        </div>
      )}
      {phases.length > 0 && others.length > 0 && (
        <select
          value=""
          aria-label={p.copyFrom}
          onChange={(e) => {
            const from = others.find((x) => x.id === e.target.value)
            if (from && confirm(`${p.copyFrom} ${from.name}`)) void repo.usePhases(subject.id, from.phases ?? null)
          }}
        >
          <option value="">{p.copyFrom}</option>
          {others.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

/** A topic's phase ticks (one chip per phase). */
export function PhaseTicks({ topic, phases }: { topic: Topic; phases: StudyPhase[] }) {
  const { t } = useI18n()
  const p = t.students.phases
  const m = t.students.map
  return (
    <div className="phase-ticks row">
      {phases.map((ph) => {
        // Three states, like the progress map: tap = next, right click = back.
        const state = phaseState(topic, ph.id)
        return (
          <button
            key={ph.id}
            className={state === 'done' ? 'chip small on' : state === 'half' ? 'chip small half' : 'chip small'}
            aria-pressed={state === 'done' ? true : state === 'half' ? 'mixed' : false}
            title={[`${ph.name}: ${m.states[state]}`, ph.description, m.cellHint].filter(Boolean).join(' · ')}
            onClick={() => repo.setPhaseState(topic.id, ph.id, nextCellState(state, 1))}
            onContextMenu={(e) => {
              e.preventDefault()
              void repo.setPhaseState(topic.id, ph.id, nextCellState(state, -1))
            }}
          >
            {state === 'done' ? '☑' : state === 'half' ? '◐' : '☐'} {ph.name}
            {topic.phase_notes?.[ph.id] ? <span aria-label={p.hasNote}> 📝</span> : null}
          </button>
        )
      })}
    </div>
  )
}

/** Per phase of a topic: what the phase is, expected hours and notes. */
export function PhaseDetails({ topic, phases }: { topic: Topic; phases: StudyPhase[] }) {
  const { t } = useI18n()
  const p = t.students.phases
  const done = new Set(topic.phases_done ?? [])
  const [big, setBig] = useState<StudyPhase | null>(null)
  return (
    <>
      <ul className="phase-details">
      {phases.map((ph) => (
        <li key={ph.id} className="stack-tight">
          <div className="row">
            <strong className="small-text grow">
              {done.has(ph.id) ? '☑' : '☐'} {ph.name}
              {ph.description ? <span className="muted"> · {ph.description}</span> : null}
            </strong>
            <label className="row small-text" title={p.hoursHint}>
              <NumberField
                className="num small"
                value={topic.phase_hours?.[ph.id] ?? null}
                placeholder="–"
                ariaLabel={`${p.hours} · ${ph.name}`}
                onChange={(h) => repo.setPhaseDetail(topic.id, ph.id, { hours: h })}
              />
              <span className="muted">{p.hours}</span>
            </label>
          </div>
          <div className="phase-note-wrap">
            <TextField
              multiline
              rows={4}
              className="textarea phase-note"
              ariaLabel={`${p.note} · ${ph.name}`}
              placeholder={p.note}
              value={topic.phase_notes?.[ph.id] ?? ''}
              onSave={(note) => repo.setPhaseDetail(topic.id, ph.id, { note })}
            />
            <button className="link small-text phase-note-expand" title={p.expandHint} onClick={() => setBig(ph)}>
              ⤢ {p.expand}
            </button>
          </div>
        </li>
      ))}
      </ul>
      {big && (
        <BigNote
          title={`${p.note} · ${big.name}`}
          value={topic.phase_notes?.[big.id] ?? ''}
          onSave={(note) => repo.setPhaseDetail(topic.id, big.id, { note })}
          onClose={() => setBig(null)}
        />
      )}
    </>
  )
}

/** A note in a big window: saved when you leave the box or close the window. */
export function BigNote({ title, value, onSave, onClose }: { title: string; value: string; onSave: (v: string) => void; onClose: () => void }) {
  const [text, setText] = useState(value)
  const save = () => {
    if (text.trim() !== value) onSave(text.trim())
  }
  const close = () => {
    save()
    onClose()
  }
  return (
    <Modal title={title} onClose={close} wide>
      <textarea className="textarea phase-note-big" aria-label={title} autoFocus rows={18} value={text} onChange={(e) => setText(e.target.value)} onBlur={save} />
    </Modal>
  )
}

/** "How am I doing": expected vs done hours per phase, and hours logged. */
export function PhaseProgressCard({ topics, phases, logged }: { topics: Topic[]; phases: StudyPhase[]; logged: number }) {
  const { t } = useI18n()
  const g = t.students.howAmI
  const r = phaseProgress(topics, phases)
  if (phases.length === 0 || topics.length === 0) return null
  const pct = (a: number, b: number) => (b > 0 ? formatPct(a / b) : '–')
  return (
    <div className="card stack">
      <h2>{g.title}</h2>
      <p className="muted small-text">{g.hint}</p>
      {r.expected === 0 ? (
        <p className="muted">{g.none}</p>
      ) : (
        <>
          <table className="phase-progress">
            <thead>
              <tr>
                <th>{g.phase}</th>
                <th className="num">{g.expected}</th>
                <th className="num">{g.done}</th>
                <th>%</th>
                <th className="num">{g.topics}</th>
              </tr>
            </thead>
            <tbody>
              {r.rows.map((x) => (
                <tr key={x.phase.id}>
                  <td title={x.phase.description ?? undefined}>{x.phase.name}</td>
                  <td className="num">{formatHours(x.expected)}</td>
                  <td className="num">{formatHours(x.done)}</td>
                  <td>
                    <div className="bar" aria-hidden>
                      <span style={{ width: x.expected > 0 ? `${Math.min(100, (x.done / x.expected) * 100)}%` : 0 }} />
                    </div>
                    <span className="small-text">{pct(x.done, x.expected)}</span>
                  </td>
                  <td className="num">
                    {x.topicsDone}/{x.topics}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th>{g.total}</th>
                <th className="num">{formatHours(r.expected)}</th>
                <th className="num">{formatHours(r.done)}</th>
                <th>{pct(r.done, r.expected)}</th>
                <th />
              </tr>
            </tfoot>
          </table>
          <p className={logged > r.expected ? 'warn small-text' : 'small-text'}>{g.logged(formatHours(logged), formatHours(r.expected))}</p>
          {r.missing > 0 && <p className="warn small-text">{g.missing(r.missing)}</p>}
        </>
      )}
    </div>
  )
}

/** Quick "add a weak point" line (Enter adds it). */
export function WeakPointInput({ topicId, onAdded }: { topicId: string; onAdded?: () => void }) {
  const { t } = useI18n()
  const w = t.students.weak
  const [text, setText] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!text.trim()) return
        void repo.addWeakPoint(topicId, text)
        setText('')
        onAdded?.()
      }}
    >
      <input style={{ width: '100%' }} placeholder={w.add} aria-label={w.add} value={text} onChange={(e) => setText(e.target.value)} />
    </form>
  )
}

/** A topic's weak points: open ones first, tick to solve, ✕ to delete. */
export function WeakPoints({ topic }: { topic: Topic }) {
  const { t, date } = useI18n()
  const w = t.students.weak
  const list = [...(topic.weak_points ?? [])].sort((a, b) => Number(a.resolved) - Number(b.resolved) || a.created_at.localeCompare(b.created_at))
  return (
    <div className="weak-points stack-tight">
      <strong className="small-text">{w.title}</strong>
      {list.length === 0 ? (
        <p className="muted small-text">{w.none}</p>
      ) : (
        <ul className="weak-list">
          {list.map((x) => (
            <li key={x.id} className={x.resolved ? 'row resolved' : 'row'}>
              <input type="checkbox" checked={x.resolved} aria-label={w.resolve(x.text, x.resolved)} onChange={() => repo.updateWeakPoint(topic.id, x.id, { resolved: !x.resolved })} />
              <span className="grow">{x.text}</span>
              <span className="muted small-text">{date(x.created_at.slice(0, 10))}</span>
              <button className="link danger" aria-label={w.delete(x.text)} onClick={() => repo.updateWeakPoint(topic.id, x.id, null)}>
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      <WeakPointInput topicId={topic.id} />
    </div>
  )
}
