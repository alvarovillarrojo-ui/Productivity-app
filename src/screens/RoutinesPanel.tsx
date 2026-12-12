// Tasks → Every week: tasks that repeat every week (e.g. "Do the laundry",
// Sunday 10:00). Each one creates a normal task every week of the active
// cycle by itself (see logic/taskActions.ts planRoutines).
import { useRef, useState } from 'react'
import * as repo from '../data/repo'
import { useActiveCycle, useGoals, useTactics } from '../data/hooks'
import { useLive } from '../data/useLive'
import { REPEAT_EVERY, type Goal, type RepeatEvery, type Routine, type Tactic } from '../data/types'
import { addDays, mondayOf, todayISO } from '../logic/weeks'
import { useI18n } from '../i18n'
import { MinutesField } from '../components/NumberField'
import TacticSelect, { tacticLabel } from '../components/TacticSelect'
import TextField from '../components/TextField'
import { TimeInput } from '../components/DateTimeInput'
import { formatHours } from '../logic/metrics'

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7]

export default function RoutinesPanel() {
  const { t, locale } = useI18n()
  const m = t.routines
  const cycle = useActiveCycle()
  const goals = useGoals(cycle?.id)
  const tactics = useTactics(cycle?.id)
  const routines = useLive(repo.listRoutines, [], [] as Routine[])
  const [editing, setEditing] = useState<string | null>(null)

  // 5 Jan 2026 was a Monday: day names in your language.
  const dayName = (d: number) => new Date(2026, 0, 4 + d).toLocaleDateString(locale, { weekday: 'long' })

  const describe = (r: Routine) =>
    [
      r.every === 'month' ? m.monthDayText(r.month_day ?? 1) : r.weekday ? dayName(r.weekday) : m.noDay,
      r.every === '2weeks' && m.every2,
      (r.weekday || r.every === 'month') && r.start_time,
      r.planned_hours !== null && formatHours(r.planned_hours),
      tacticLabel(r.tactic_id, goals, tactics, t.common.other),
    ]
      .filter(Boolean)
      .join(' · ')

  return (
    <section className="stack">
      <div className="card stack">
        <h2>🔁 {m.title}</h2>
        <p className="muted small-text">{m.hint}</p>
        {cycle === null && <p className="warn small-text">{m.noCycle}</p>}
        <RoutineForm goals={goals} tactics={tactics} dayName={dayName} onSave={(data) => repo.createRoutine(data)} />
      </div>

      <div className="card">
        {routines.length === 0 ? (
          <p className="muted">{m.empty}</p>
        ) : (
          <ul className="routine-list">
            {routines.map((r) =>
              editing === r.id ? (
                <li key={r.id} className="stack">
                  <RoutineForm
                    goals={goals}
                    tactics={tactics}
                    dayName={dayName}
                    initial={r}
                    onSave={async (data) => {
                      await repo.updateRoutine(r.id, data)
                      setEditing(null)
                    }}
                    onCancel={() => setEditing(null)}
                  />
                  <span className="muted small-text">{m.editHint}</span>
                </li>
              ) : (
              <li key={r.id} className={r.active ? '' : 'paused'}>
                <div className="grow">
                  <TextField value={r.title} required ariaLabel={m.name} onSave={(v) => repo.updateRoutine(r.id, { title: v })} />
                  <span className="muted small-text">{describe(r)}</span>
                </div>
                <button className="link" onClick={() => setEditing(r.id)}>
                  {t.common.edit}
                </button>
                <label className="row small-text">
                  <input type="checkbox" checked={r.active} onChange={(e) => repo.updateRoutine(r.id, { active: e.target.checked })} />
                  {r.active ? m.active : m.paused}
                </label>
                <button className="link danger" onClick={() => confirm(m.confirmDelete(r.title)) && repo.deleteRoutine(r.id)}>
                  {t.common.delete}
                </button>
              </li>
              ),
            )}
          </ul>
        )}
      </div>
    </section>
  )
}

type RoutineData = Omit<Routine, 'id' | 'created_at' | 'active'>

/** The routine form: to add one, or to change one (`initial`). */
function RoutineForm({
  goals,
  tactics,
  dayName,
  initial,
  onSave,
  onCancel,
}: {
  goals: Goal[]
  tactics: Tactic[]
  dayName: (d: number) => string
  initial?: Routine
  onSave: (data: RoutineData) => Promise<unknown>
  onCancel?: () => void
}) {
  const { t } = useI18n()
  const m = t.routines
  const titleRef = useRef<HTMLInputElement>(null)
  const [title, setTitle] = useState(initial?.title ?? '')
  const [weekday, setWeekday] = useState<number | null>(initial?.weekday ?? null)
  const [time, setTime] = useState(initial?.start_time ?? '')
  const [hours, setHours] = useState<number | null>(initial?.planned_hours ?? null)
  const [tacticId, setTacticId] = useState<string | null>(initial?.tactic_id ?? null)
  const [every, setEvery] = useState<RepeatEvery>(initial?.every ?? 'week')
  const [monthDay, setMonthDay] = useState(initial?.month_day ?? 1)
  const [startNext, setStartNext] = useState(false)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    const monthly = every === 'month'
    const thisMonday = mondayOf(todayISO())
    // Every 2 weeks: an edited one keeps its rhythm unless it just became "every 2 weeks".
    const keepStart = initial?.every === '2weeks' && every === '2weeks' ? (initial.start_week ?? null) : null
    const data: RoutineData = {
      title: title.trim(),
      tactic_id: tacticId,
      every: every === 'week' ? null : every,
      weekday: monthly ? null : weekday,
      month_day: monthly ? monthDay : null,
      start_week: every === '2weeks' ? (keepStart ?? (startNext ? addDays(thisMonday, 7) : thisMonday)) : null,
      start_time: (monthly || weekday) && time ? time : null,
      planned_hours: hours,
    }
    if (!initial) {
      setTitle('') // clear first, so anything typed while saving isn't lost
      setTime('')
      setHours(null)
      titleRef.current?.focus()
    }
    await onSave(data)
  }

  return (
    <form className="routine-form" onSubmit={submit}>
      <input ref={titleRef} className="grow" placeholder={m.placeholder} aria-label={m.name} value={title} onChange={(e) => setTitle(e.target.value)} />
      <select aria-label={m.every} title={m.every} value={every} onChange={(e) => setEvery(e.target.value as RepeatEvery)}>
        {REPEAT_EVERY.map((r) => (
          <option key={r} value={r}>
            {m.everyLabel[r]}
          </option>
        ))}
      </select>
      {every === 'month' ? (
        <select aria-label={m.monthDay} title={m.monthDay} value={monthDay} onChange={(e) => setMonthDay(Number(e.target.value))}>
          {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
            <option key={n} value={n}>
              {m.monthDayText(n)}
            </option>
          ))}
        </select>
      ) : (
        <select aria-label={m.day} value={weekday ?? ''} onChange={(e) => setWeekday(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{m.noDay}</option>
          {WEEKDAYS.map((d) => (
            <option key={d} value={d}>
              {dayName(d)}
            </option>
          ))}
        </select>
      )}
      {every === '2weeks' && !(initial?.every === '2weeks') && (
        <select aria-label={m.startWeek} title={m.startWeek} value={startNext ? 'next' : 'this'} onChange={(e) => setStartNext(e.target.value === 'next')}>
          <option value="this">
            {m.startWeek}: {m.thisWeek}
          </option>
          <option value="next">
            {m.startWeek}: {m.nextWeek}
          </option>
        </select>
      )}
      <TimeInput
        aria-label={m.time}
        title={weekday || every === 'month' ? m.time : m.timeNeedsDay}
        disabled={!weekday && every !== 'month'}
        value={time}
        onChange={setTime}
      />
      <MinutesField ariaLabel={m.hours} hours={hours} onChange={setHours} />
      <TacticSelect goals={goals} tactics={tactics} value={tacticId} onChange={setTacticId} />
      <button className="btn primary" type="submit" disabled={!title.trim()}>
        {initial ? t.common.save : t.common.add}
      </button>
      {onCancel && (
        <button className="btn" type="button" onClick={onCancel}>
          {t.common.cancel}
        </button>
      )}
    </form>
  )
}
