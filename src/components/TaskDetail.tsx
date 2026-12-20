// The task panel: tap a task anywhere to open it. Every field of the task:
// title, priority, notes, date, time, hours, goal, subject (and topic/exam)
// the block of the plan it will be done in, its area and its own colour.
import { useState } from 'react'
import * as repo from '../data/repo'
import { useGoals, useTactics, useWeekTasks } from '../data/hooks'
import { useLive } from '../data/useLive'
import { TASK_PRIORITIES, type Cycle, type Task, type TaskPriority } from '../data/types'
import { useI18n } from '../i18n'
import { blocksForTask, isBlock, subjectItemsOf, subjectItemsPatch } from '../logic/taskActions'
import { addDays, weekEnd, weekStart } from '../logic/weeks'
import Modal from './Modal'
import { MinutesField } from './NumberField'
import TacticSelect from './TacticSelect'
import SubjectSelect from './SubjectSelect'
import BlockSubjects from './BlockSubjects'
import StudyTargetSelect from './StudyTargetSelect'
import { DateInput, TimeInput } from './DateTimeInput'
import AreaColorFields, { useTaskColors } from './AreaColorFields'

export default function TaskDetail({ task, onClose }: { task: Task; onClose: () => void }) {
  const { t, date } = useI18n()
  const e = t.tasks.edit
  const cycle = useLive(() => repo.getCycle(task.cycle_id), [task.cycle_id], undefined as Cycle | undefined)
  const goals = useGoals(task.cycle_id)
  const tactics = useTactics(task.cycle_id)
  const weekTasks = useWeekTasks(task.cycle_id, task.week_number)
  const [form, setForm] = useState(task)
  const colors = useTaskColors(goals, tactics)
  const set = (patch: Partial<Task>) => setForm({ ...form, ...patch })

  // The week can change here (to any week of the cycle); the date stays inside it.
  const minDate = cycle ? weekStart(cycle, form.week_number) : ''
  const maxDate = cycle ? weekEnd(cycle, form.week_number) : ''
  const movedWeek = form.week_number !== task.week_number
  const dateOk = !form.planned_date || !cycle || (form.planned_date >= minDate && form.planned_date <= maxDate)
  const valid = form.title.trim() !== '' && dateOk
  const block = isBlock(task, tactics)
  const blocks = block ? [] : blocksForTask(task, weekTasks, tactics)
  const blockLabel = (b: Task) => [b.planned_date ? date(b.planned_date) : null, b.start_time, b.title].filter(Boolean).join(' · ')

  const save = async (ev: React.FormEvent) => {
    ev.preventDefault()
    if (!valid) return
    await repo.updateTask(task.id, {
      week_number: form.week_number,
      title: form.title.trim(),
      priority: form.priority ?? null,
      tactic_id: form.tactic_id,
      planned_date: form.planned_date || null,
      // A time only makes sense with a date.
      start_time: form.planned_date ? form.start_time || null : null,
      planned_hours: form.planned_hours,
      actual_hours: form.actual_hours,
      notes: form.notes,
      subject_id: form.subject_id ?? null,
      topic_id: form.subject_id ? (form.topic_id ?? null) : null,
      exam_id: form.subject_id ? (form.exam_id ?? null) : null,
      subject_ids: form.subject_ids ?? null,
      subject_items: form.subject_items ?? null,
      // A block of several days: its last day (only after its first day).
      end_date: block && form.planned_date && form.end_date && form.end_date > form.planned_date ? form.end_date : null,
      category_id: form.category_id ?? null,
      color: form.color ?? null,
      // A task moved to another week leaves its block (that block stays in the old week).
      ...(block ? {} : { block_id: movedWeek ? null : (form.block_id ?? null) }),
    })
    onClose()
  }

  return (
    <Modal title={e.detailTitle} onClose={onClose}>
      <form className="stack task-detail" onSubmit={save}>
        <input className="task-detail-title" aria-label={e.title} value={form.title} autoFocus onChange={(x) => set({ title: x.target.value })} />

        <div className="field">
          <span>{e.priority}</span>
          <div className="row" role="radiogroup" aria-label={e.priority}>
            {TASK_PRIORITIES.map((p: TaskPriority) => {
              const on = (form.priority ?? 'medium') === p
              return (
                <button key={p} type="button" role="radio" aria-checked={on} className={`chip prio-chip prio-${p}${on ? ' on' : ''}`} onClick={() => set({ priority: p })}>
                  <span className={`prio-dot prio-${p}`} /> {e.priorities[p]}
                </button>
              )
            })}
          </div>
        </div>

        <label className="field">
          <span>{e.notes}</span>
          <textarea className="textarea" rows={5} placeholder={e.notesPlaceholder} value={form.notes} onChange={(x) => set({ notes: x.target.value })} />
        </label>

        <div className="row">
          {cycle && (
            <label className="field">
              <span>{e.week}</span>
              <select
                value={form.week_number}
                onChange={(x) => {
                  const w = Number(x.target.value)
                  // A date of another week no longer fits: it goes back to "this week" (no day).
                  set({ week_number: w, ...(form.planned_date && (form.planned_date < weekStart(cycle, w) || form.planned_date > weekEnd(cycle, w)) ? { planned_date: null, start_time: null } : {}) })
                }}
              >
                {Array.from({ length: cycle.length_weeks }, (_, i) => i + 1).map((w) => (
                  <option key={w} value={w}>
                    {e.weekN(w)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>{e.date}</span>
            <DateInput min={minDate || undefined} max={maxDate || undefined} value={form.planned_date ?? ''} onChange={(v) => set({ planned_date: v || null })} />
          </label>
          {block && form.planned_date && (
            <label className="field">
              <span>{t.calendar.until}</span>
              <DateInput min={addDays(form.planned_date, 1)} max={cycle ? addDays(weekStart(cycle, cycle.length_weeks), 6) : undefined} value={form.end_date ?? ''} onChange={(v) => set({ end_date: v || null })} />
            </label>
          )}
          <label className="field">
            <span>{e.startTime}</span>
            <TimeInput disabled={!form.planned_date} value={form.start_time ?? ''} onChange={(v) => set({ start_time: v || null })} />
          </label>
          <label className="field">
            <span>{e.plannedH}</span>
            <MinutesField hours={form.planned_hours} placeholder="–" onChange={(v) => set({ planned_hours: v })} />
          </label>
          <label className="field">
            <span>{e.actualH}</span>
            <MinutesField hours={form.actual_hours} placeholder="–" onChange={(v) => set({ actual_hours: v })} />
          </label>
        </div>
        {!dateOk && <p className="bad small-text">{e.dateInWeek}</p>}

        <label className="field">
          <span>{t.projects.goal}</span>
          <TacticSelect goals={goals} tactics={tactics} value={form.tactic_id} onChange={(id) => set({ tactic_id: id })} />
        </label>

        <AreaColorFields
          categories={colors.categories}
          categoryId={form.category_id ?? null}
          color={form.color ?? null}
          autoColor={colors.autoColorOf(form)}
          onChange={(patch) => set(patch)}
        />

        {!block && (
          <label className="field">
            <span>{e.block}</span>
            <select value={form.block_id ?? ''} onChange={(x) => set({ block_id: x.target.value || null })}>
              <option value="">{e.noBlock}</option>
              {blocks.map((b) => (
                <option key={b.id} value={b.id}>
                  {blockLabel(b)}
                </option>
              ))}
            </select>
            <span className="muted small-text">{e.blockHint}</span>
          </label>
        )}

        <div className="row">
          {block ? (
            <BlockSubjects items={subjectItemsOf(form)} onChange={(items) => set(subjectItemsPatch(items))} />
          ) : (
            <label className="field">
              <span>{e.subject}</span>
              <SubjectSelect value={form.subject_id ?? null} onChange={(id) => set({ subject_id: id, subject_ids: null, subject_items: null, topic_id: null, exam_id: null })} />
            </label>
          )}
          {!block && form.subject_id && (
            <label className="field">
              <span>{t.students.studyFor}</span>
              <StudyTargetSelect subjectId={form.subject_id} value={{ topic_id: form.topic_id ?? null, exam_id: form.exam_id ?? null }} onChange={(target) => set(target)} />
            </label>
          )}
        </div>

        <div className="row">
          <button className="btn primary" type="submit" disabled={!valid}>
            {t.common.save}
          </button>
          <button className="btn" type="button" onClick={onClose}>
            {t.common.cancel}
          </button>
          <button
            className="link danger"
            type="button"
            data-shortcut="delete"
            style={{ marginLeft: 'auto' }}
            onClick={async () => {
              if (!confirm(t.tasks.confirmDelete(task.title))) return
              await repo.deleteTask(task.id)
              onClose()
            }}
          >
            {t.common.delete}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** A small coloured dot: red = high, amber = medium, grey = low (none when not chosen). */
export function PriorityDot({ priority }: { priority?: TaskPriority | null }) {
  const { t } = useI18n()
  if (!priority) return null
  const label = `${t.tasks.edit.priority}: ${t.tasks.edit.priorities[priority]}`
  return <span className={`prio-dot prio-${priority}`} role="img" aria-label={label} title={label} />
}
