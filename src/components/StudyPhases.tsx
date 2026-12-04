// Exam period pieces of the Students tab: a subject's phases (edit, order,
// weights, copy), the phase ticks of a topic, and a topic's weak points.
import { useState } from 'react'
import * as repo from '../data/repo'
import type { StudyPhase, Subject, Topic } from '../data/types'
import { useI18n } from '../i18n'
import { phaseShares } from '../logic/examPlan'
import { formatPct } from '../logic/metrics'
import NumberField from './NumberField'
import TextField from './TextField'

const newPhaseId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`)

/** The phases of a subject: add, rename, weight, reorder, delete, or start from the template / another subject. */
export function PhasesCard({ subject, subjects }: { subject: Subject; subjects: Subject[] }) {
  const { t } = useI18n()
  const p = t.students.phases
  const phases = subject.phases ?? []
  const [name, setName] = useState('')
  const set = (list: StudyPhase[]) => repo.setPhases(subject.id, list)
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
            <li key={ph.id} className="row">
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
            </li>
          ))}
        </ul>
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
  const done = new Set(topic.phases_done ?? [])
  return (
    <div className="phase-ticks row">
      {phases.map((ph) => {
        const on = done.has(ph.id)
        return (
          <button key={ph.id} className={on ? 'chip small on' : 'chip small'} aria-pressed={on} title={p.tick(ph.name, on)} onClick={() => repo.togglePhaseDone(topic.id, ph.id)}>
            {on ? '☑' : '☐'} {ph.name}
          </button>
        )
      })}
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
