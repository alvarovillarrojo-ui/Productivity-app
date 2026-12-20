// Pick a subject (Students tab) for a task or a free pomodoro, and a small
// tag that shows a task's subject in task lists.
import * as repo from '../data/repo'
import { useLive } from '../data/useLive'
import type { Subject } from '../data/types'
import { useI18n } from '../i18n'
import { subjectColorOf } from './useCalendarEvents'

const useSubjects = () => useLive(repo.listSubjects, [], [] as Subject[])

export default function SubjectSelect({
  value,
  onChange,
  disabled,
}: {
  value: string | null
  onChange: (id: string | null) => void
  disabled?: boolean
}) {
  const { t } = useI18n()
  const subjects = useSubjects().filter((s) => !s.archived || s.id === value)
  if (subjects.length === 0) return null
  return (
    <select aria-label={t.students.subject} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{t.students.noSubject}</option>
      {subjects.map((s) => (
        <option key={s.id} value={s.id}>
          {s.name}
        </option>
      ))}
    </select>
  )
}

export function SubjectTag({ id }: { id: string }) {
  const subjects = useSubjects()
  const index = subjects.findIndex((s) => s.id === id)
  if (index < 0) return null
  const s = subjects[index]
  return (
    <span className="subject-tag">
      <span className="dot-color" style={{ background: subjectColorOf(s, index), margin: 0 }} />
      {s.name}
    </span>
  )
}

/** Several subjects (a block can mix them): chips with ✕ and a list to add one more. */
export function SubjectsPicker({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useI18n()
  const all = useSubjects()
  const subjects = all.filter((s) => !s.archived || value.includes(s.id))
  if (subjects.length === 0) return null
  const left = subjects.filter((s) => !value.includes(s.id))
  return (
    <div className="row subjects-picker">
      {value.map((id) => {
        const index = all.findIndex((s) => s.id === id)
        const s = all[index]
        if (!s) return null
        return (
          <span key={id} className="subject-tag">
            <span className="dot-color" style={{ background: subjectColorOf(s, index), margin: 0 }} />
            {s.name}
            <button type="button" className="subject-x" aria-label={t.students.removeSubject(s.name)} title={t.students.removeSubject(s.name)} onClick={() => onChange(value.filter((x) => x !== id))}>
              ✕
            </button>
          </span>
        )
      })}
      {left.length > 0 && (
        <select aria-label={t.students.addSubject} value="" onChange={(e) => e.target.value && onChange([...value, e.target.value])}>
          <option value="">{t.students.addSubject}</option>
          {left.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}
