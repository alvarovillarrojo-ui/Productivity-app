// Colour areas of the calendar (Uni, Día a día, Viajes, Deadlines
// and your own): rename, recolour, add, delete. Changing an area's colour
// changes every event in it at once. Used in Options and in the calendar's
// "Colores y áreas" window.
import { useState } from 'react'
import * as repo from '../data/repo'
import type { EventCategory, Goal } from '../data/types'
import { useI18n } from '../i18n'
import ColorPicker from './ColorPicker'
import TextField from './TextField'
import { goalColorOf, PICKER_COLORS } from './colors'

export default function AreasEditor({ categories: all, goals }: { categories: EventCategory[]; goals: Goal[] }) {
  const { t } = useI18n()
  // The old "Exámenes" area is no longer used (exams go to Deadlines).
  const categories = all.filter((x) => x.fixed !== 'exam')
  const c = t.calendar
  const [name, setName] = useState('')
  const add = async () => {
    if (!name.trim()) return
    // A new area gets a colour no area or goal uses yet.
    const used = new Set([...categories.map((x) => x.color), ...goals.map((g, i) => goalColorOf(g, i))])
    await repo.createCategory(name.trim(), PICKER_COLORS.find((col) => !used.has(col)) ?? PICKER_COLORS[0])
    setName('')
  }
  const remove = async (cat: EventCategory) => {
    if (confirm(c.confirmDeleteCategory(cat.name))) await repo.deleteCategory(cat.id)
  }
  return (
    <div className="stack">
      <p className="muted small-text">{c.categoriesHint}</p>
      {categories.map((cat, i) => (
        <div key={cat.id} className="category-row stack-tight">
          {!cat.fixed && categories[i - 1]?.fixed && <h3>{c.yourAreas}</h3>}
          <div className="row spread">
            <TextField className="grow" ariaLabel={c.categoryName} value={cat.name} required onSave={(n) => repo.updateCategory(cat.id, { name: n })} />
            {cat.fixed ? (
              <span className="muted small-text">🔒 {c.fixedTag}</span>
            ) : (
              <button className="link danger" onClick={() => remove(cat)}>
                {t.common.delete}
              </button>
            )}
          </div>
          {cat.fixed && <p className="muted small-text">{c.areaHints[cat.fixed]}</p>}
          <ColorPicker value={cat.color} auto={cat.color} label={c.color} autoLabel={c.color} hideAuto onChange={(color) => color && repo.updateCategory(cat.id, { color })} />
        </div>
      ))}
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault()
          add()
        }}
      >
        <input className="grow" value={name} placeholder={c.categoryPlaceholder} aria-label={c.categoryName} onChange={(e) => setName(e.target.value)} />
        <button className="btn primary" type="submit">
          + {c.addCategory}
        </button>
      </form>
    </div>
  )
}
