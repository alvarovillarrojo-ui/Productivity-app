// What opens when you tap a task or a block outside the Calendar screen (Home,
// Day, the weekly planner, Focus): the SAME window as in the Calendar (its
// subjects, the tasks inside, notes, day/time, Duplicar, Borrar, area and
// colour), so every calendar offers the same options. Outside a cycle (or a
// task without a day) the task panel opens instead.
import { useState } from 'react'
import type { Tactic, Task } from '../data/types'
import { useActiveCycle, useGoals } from '../data/hooks'
import { TaskDialog } from '../screens/CalendarScreen'
import { todayISO } from '../logic/weeks'
import TaskDetail from './TaskDetail'

export default function TaskWindow({ task, tasks, tactics, onClose }: { task: Task; tasks: Task[]; tactics: Tactic[]; onClose: () => void }) {
  const cycle = useActiveCycle()
  const goals = useGoals(cycle?.id)
  // After "Duplicar" the copy opens in the same window.
  const [openId, setOpenId] = useState(task.id)
  const shown = tasks.find((x) => x.id === openId) ?? (openId === task.id ? task : null)
  if (cycle === undefined) return null
  if (!cycle || cycle.id !== task.cycle_id || !shown || !shown.planned_date) return <TaskDetail task={task} onClose={onClose} />
  return (
    <TaskDialog
      key={shown.id}
      task={shown}
      cycle={cycle}
      goals={goals}
      tactics={tactics}
      tasks={tasks}
      date={shown.planned_date ?? todayISO()}
      time={shown.start_time ?? '09:00'}
      onDuplicate={(copy) => setOpenId(copy.id)}
      onClose={onClose}
    />
  )
}
