// What opens when you tap a task or a block in a mini calendar (Home, the
// weekly planner): a BLOCK opens "What will you do in this block?" (its
// subject and the tasks inside, to add, pick or tick), with "More details…"
// for its day, time and the rest; a normal TASK opens the task panel.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { Tactic, Task } from '../data/types'
import * as repo from '../data/repo'
import { useI18n } from '../i18n'
import { isBlock, ownSubjects, subjectsPatch } from '../logic/taskActions'
import { SubjectsPicker } from './SubjectSelect'
import BlockTasks from './BlockTasks'
import Modal from './Modal'
import TaskDetail from './TaskDetail'
import TaskNotes from './TaskNotes'

export default function TaskWindow({ task, tasks, tactics, onClose }: { task: Task; tasks: Task[]; tactics: Tactic[]; onClose: () => void }) {
  const { t, date } = useI18n()
  const [details, setDetails] = useState(false)
  if (details || !isBlock(task, tactics)) return <TaskDetail task={task} onClose={onClose} />

  const when = [task.planned_date && date(task.planned_date), task.start_time].filter(Boolean).join(' · ')
  return (
    <Modal title={t.blocks.windowTitle} onClose={onClose}>
      <p style={{ margin: 0 }}>
        <strong>{task.title}</strong>
        {when && <span className="muted"> · {when}</span>}
      </p>
      <div className="row small-text">
        <span className="muted">{t.students.subjects}</span>
        <SubjectsPicker value={ownSubjects(task)} onChange={(ids) => repo.updateTask(task.id, subjectsPatch(task, ids))} />
      </div>
      <TaskNotes task={task} />
      <BlockTasks block={task} tasks={tasks} tactics={tactics} canAdd />
      <div className="row spread">
        <button className="btn primary" onClick={onClose}>
          {t.blocks.done}
        </button>
        <div className="row">
          <button className="btn" onClick={() => setDetails(true)}>
            {t.calendar.moreDetails}
          </button>
          <Link className="small-text" to="/day?view=close">
            {t.blocks.markInClosing} →
          </Link>
        </div>
      </div>
    </Modal>
  )
}
