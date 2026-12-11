// The tasks placed inside a block of the plan: what you will actually do in
// that session (e.g. block "Study 2h" → "Finish DCF exercise"). They can be
// ticked here; with `canAdd`, tasks can also be added, created or taken out.
import { TimeInput } from './DateTimeInput'
import { useState } from 'react'
import * as repo from '../data/repo'
import type { Tactic, Task } from '../data/types'
import { useI18n } from '../i18n'
import { attachableTasks, tasksInBlock } from '../logic/taskActions'
import StatusButtons from './StatusButtons'
import SubjectSelect, { SubjectTag } from './SubjectSelect'
import StudyTargetSelect, { type StudyTarget } from './StudyTargetSelect'
import { minimumOf } from './TacticSelect'
import TaskNotes from './TaskNotes'

export default function BlockTasks({ block, tasks, tactics, canAdd }: { block: Task; tasks: Task[]; tactics: Tactic[]; canAdd?: boolean }) {
  const { t } = useI18n()
  const b = t.blocks
  const inside = tasksInBlock(block.id, tasks)
  const free = canAdd ? attachableTasks(block, tasks, tactics) : []
  const [title, setTitle] = useState('')
  // The subject of the next task written here (stays for the one after; starts with the block's).
  const [subjectId, setSubjectId] = useState<string | null>(block.subject_id ?? null)
  const [target, setTarget] = useState<StudyTarget>({ topic_id: null, exam_id: null })
  // Where a new task goes: inside this block, or a normal task (same day and goal, not in the block).
  const [where, setWhere] = useState<'inside' | 'apart'>('inside')
  const [madeApart, setMadeApart] = useState<string | null>(null)
  // A separate task can have its own time, so it shows at that time in the calendar.
  const [time, setTime] = useState('')

  if (!canAdd && inside.length === 0) return null

  const create = async () => {
    const name = title.trim()
    if (!name) return
    setTitle('') // at once, so typing the next one right away isn't mixed in
    await repo.createTask({
      cycle_id: block.cycle_id,
      week_number: block.week_number,
      title: name,
      tactic_id: block.tactic_id,
      planned_date: block.planned_date,
      subject_id: subjectId,
      topic_id: subjectId ? target.topic_id : null,
      exam_id: subjectId ? target.exam_id : null,
      block_id: where === 'inside' ? block.id : null,
      ...(where === 'apart' && block.planned_date && time ? { start_time: time } : {}),
    })
    setMadeApart(where === 'apart' ? name : null)
  }

  return (
    <div className="block-tasks">
      {canAdd && <h3>{b.insideTitle}</h3>}

      {inside.length === 0 ? (
        <p className="muted small-text">{b.insideEmpty}</p>
      ) : (
        <ul className="block-task-list">
          {inside.map((x) => (
            <li key={x.id} className={`status-${x.status}`}>
              <StatusButtons task={x} minimum={minimumOf(x.tactic_id, tactics)} />
              <span className="grow stack-tight">
                <span>
                  {x.title} {x.subject_id && <SubjectTag id={x.subject_id} />}
                </span>
                <TaskNotes task={x} compact={!canAdd} />
              </span>
              {canAdd && (
                <button className="link" aria-label={b.takeOut(x.title)} title={b.takeOut(x.title)} onClick={() => repo.updateTask(x.id, { block_id: null })}>
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canAdd && (
        <div className="stack-tight">
          {free.length > 0 && (
            <select
              value=""
              aria-label={b.addExisting}
              onChange={(e) => e.target.value && repo.updateTask(e.target.value, { block_id: block.id })}
            >
              <option value="">{b.addExisting}</option>
              {free.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          )}
          <div className="seg block-where" role="group" aria-label={b.whereLabel}>
            <button type="button" className={where === 'inside' ? 'on' : ''} aria-pressed={where === 'inside'} onClick={() => setWhere('inside')}>
              {b.whereInside}
            </button>
            <button type="button" className={where === 'apart' ? 'on' : ''} aria-pressed={where === 'apart'} onClick={() => setWhere('apart')}>
              {b.whereApart}
            </button>
          </div>
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault()
              create()
            }}
          >
            <input className="grow" value={title} placeholder={where === 'inside' ? b.newInside : b.newApart} aria-label={where === 'inside' ? b.newInside : b.newApart} onChange={(e) => setTitle(e.target.value)} />
            {where === 'apart' && block.planned_date && <TimeInput aria-label={t.tasks.timeOptional} title={t.tasks.timeOptional} value={time} onChange={setTime} />}
            <button className="btn" type="submit">
              + {t.common.add}
            </button>
          </form>
          {madeApart && <p className="muted small-text">{b.madeApart(madeApart)}</p>}
          <div className="row small-text block-subject">
            <span className="muted">{b.subjectOfNew}</span>
            <SubjectSelect
              value={subjectId}
              onChange={(id) => {
                setSubjectId(id)
                setTarget({ topic_id: null, exam_id: null })
              }}
            />
            {subjectId && <StudyTargetSelect subjectId={subjectId} value={target} onChange={setTarget} />}
          </div>
        </div>
      )}
    </div>
  )
}

/** "☑ 1/2": done / total tasks inside a block (empty when there are none). */
export function blockBadge(blockId: string, tasks: Task[]): string {
  const inside = tasksInBlock(blockId, tasks)
  if (inside.length === 0) return ''
  return `☑ ${inside.filter((x) => x.status === 'done').length}/${inside.length}`
}

/**
 * A list of blocks of the plan, each with the tasks inside it and a way to
 * add more (Day → Opening for today, Closing for tomorrow).
 */
export function BlocksToFill({ blocks, tasks, tactics, showDay }: { blocks: Task[]; tasks: Task[]; tactics: Tactic[]; showDay?: boolean }) {
  const { t, date } = useI18n()
  // By day (blocks with no day last), then by time.
  const sorted = [...blocks].sort((a, b) => (a.planned_date ?? '9').localeCompare(b.planned_date ?? '9') || (a.start_time ?? '99').localeCompare(b.start_time ?? '99'))
  return (
    <ul className="blocks-fill">
      {sorted.map((block) => (
        <li key={block.id} className="card-inset">
          <strong>
            {showDay ? `${block.planned_date ? date(block.planned_date) : t.weekPlan.noDay} · ` : ''}
            {block.start_time ? `${block.start_time} · ` : ''}
            {block.title}
          </strong>
          <BlockTasks block={block} tasks={tasks} tactics={tactics} canAdd />
        </li>
      ))}
    </ul>
  )
}
