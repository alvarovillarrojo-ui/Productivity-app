// A task's notes right under its title (lists, the block window), so they
// are seen without opening the task panel. Tap them (or "📝 + nota") to
// write there; they are saved when you leave the box.
import { useState } from 'react'
import * as repo from '../data/repo'
import type { Task } from '../data/types'
import { useI18n } from '../i18n'
import TextField from './TextField'

export default function TaskNotes({ task, compact }: { task: Pick<Task, 'id' | 'title' | 'notes'>; compact?: boolean }) {
  const { t } = useI18n()
  const e = t.tasks.edit
  const [editing, setEditing] = useState(false)
  const notes = task.notes.trim()
  if (editing) {
    return (
      <div className="task-notes editing" onBlur={() => setTimeout(() => setEditing(false), 0)}>
        <TextField multiline rows={2} className="textarea small-text" ariaLabel={e.notesOf(task.title)} placeholder={e.notesPlaceholder} value={task.notes} onSave={(notes) => repo.updateTask(task.id, { notes })} autoFocus />
      </div>
    )
  }
  if (!notes) {
    return compact ? null : (
      <button type="button" className="link small-text task-notes-add" aria-label={e.addNote(task.title)} onClick={() => setEditing(true)}>
        📝 {e.addNoteShort}
      </button>
    )
  }
  return (
    <button type="button" className="task-notes" aria-label={e.editNotes(task.title)} title={e.editNotes(task.title)} onClick={() => setEditing(true)}>
      📝 {notes}
    </button>
  )
}
