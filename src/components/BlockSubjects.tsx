// The subjects of a block (decided with the owner): first thing in the block
// window. Each line = a subject, its topic or exam, and a note for that
// session; "+ Añadir asignatura" adds another. The block's hours count for
// the first one (subjectItemsPatch keeps subject_id in sync).
import { useRef } from 'react'
import * as repo from '../data/repo'
import { useLive } from '../data/useLive'
import type { Subject, SubjectItem } from '../data/types'
import { useI18n } from '../i18n'
import StudyTargetSelect from './StudyTargetSelect'
import SubjectSelect from './SubjectSelect'
import TextField from './TextField'

export default function BlockSubjects({ items, onChange: save }: { items: SubjectItem[]; onChange: (items: SubjectItem[]) => void }) {
  const { t } = useI18n()
  const s = t.students
  // The latest list, also between two changes made before the screen updates
  // (writing a note, then at once adding a subject): neither may undo the other.
  const latest = useRef(items)
  latest.current = items
  const update = (f: (list: SubjectItem[]) => SubjectItem[]) => {
    latest.current = f(latest.current)
    save(latest.current)
  }
  const subjects = useLive(repo.listSubjects, [], [] as Subject[]).filter((x) => !x.archived)
  if (subjects.length === 0 && items.length === 0) return null
  const change = (i: number, patch: Partial<SubjectItem>) => update((list) => list.map((x, j) => (j === i ? { ...x, ...patch } : x)))
  const remove = (i: number) => update((list) => list.filter((_, j) => j !== i))
  // A subject can come back (e.g. Finanzas topic 1 and Finanzas topic 2).
  const left = subjects
  return (
    <div className="field block-subjects">
      <span>{s.subjects}</span>
      {items.map((it, i) => (
        <div key={`${i}-${it.subject_id}`} className="block-subject-line">
          <div className="row">
            <SubjectSelect value={it.subject_id} onChange={(id) => (id ? change(i, { subject_id: id, topic_id: null, exam_id: null }) : remove(i))} />
            <StudyTargetSelect
              subjectId={it.subject_id}
              value={{ topic_id: it.topic_id ?? null, exam_id: it.exam_id ?? null }}
              onChange={(target) => change(i, target)}
            />
            <button type="button" className="subject-x" aria-label={s.removeSubject(subjects.find((x) => x.id === it.subject_id)?.name ?? '')} onClick={() => remove(i)}>
              ✕
            </button>
          </div>
          <TextField value={it.note ?? ''} placeholder={s.subjectNote} ariaLabel={s.subjectNote} onSave={(note) => change(i, { note })} />
        </div>
      ))}
      {left.length > 0 && (
        <select
          className="block-subject-add"
          aria-label={s.addSubject}
          value=""
          onChange={(e) => {
            const id = e.target.value
            if (id) update((list) => [...list, { subject_id: id, topic_id: null, exam_id: null, note: '' }])
          }}
        >
          <option value="">{s.addSubject}</option>
          {left.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      )}
      {items.length > 1 && <span className="muted small-text">{s.blockSubjectsHint}</span>}
    </div>
  )
}
