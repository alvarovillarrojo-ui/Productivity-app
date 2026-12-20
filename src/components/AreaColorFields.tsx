// The area and own colour of a task or block (decided with the owner): the
// colour is its own colour, else its area's, else its goal's, else grey.
// `useTaskColors` gives that colour everywhere tasks are drawn.
import * as repo from '../data/repo'
import { useLive } from '../data/useLive'
import type { EventCategory, Goal, Tactic, Task } from '../data/types'
import { useI18n } from '../i18n'
import { isPickableArea, resolveTaskColor } from '../logic/areas'
import ColorPicker from './ColorPicker'
import { goalColorOf } from './colors'

/** Grey: a task with no colour, no area and no goal. */
export const OTHER_TASK_COLOR = '#94a3b8'

type Colourable = Pick<Task, 'tactic_id'> & { color?: string | null; category_id?: string | null }

/** The areas, and the colour of any task or block of these goals. */
export function useTaskColors(goals: Goal[], tactics: Tactic[]) {
  const categories = useLive(repo.listCategories, [], [] as EventCategory[])
  const goalColor = new Map(goals.map((g, i) => [g.id, goalColorOf(g, i)]))
  const tacticGoal = new Map(tactics.map((x) => [x.id, x.goal_id]))
  const goalColorOfTask = (task: Colourable): string | null => {
    const goalId = task.tactic_id ? tacticGoal.get(task.tactic_id) : undefined
    return (goalId !== undefined && goalColor.get(goalId)) || null
  }
  const colorOf = (task: Colourable): string => resolveTaskColor(task, goalColorOfTask(task), categories, OTHER_TASK_COLOR)
  /** The colour it would have without its own colour (the "A" swatch). */
  const autoColorOf = (task: Colourable): string => colorOf({ ...task, color: null })
  return { categories, colorOf, autoColorOf }
}

/** Area chips + colour swatches. Each change is passed on at once. */
export default function AreaColorFields({
  categories,
  categoryId,
  color,
  autoColor,
  onChange,
  fewer,
}: {
  /** Fewer colour swatches (two lines), for the block window. */
  fewer?: boolean
  categories: EventCategory[]
  categoryId: string | null
  color: string | null
  /** The colour it gets without its own colour (area or goal). */
  autoColor: string
  onChange: (patch: { category_id?: string | null; color?: string | null }) => void
}) {
  const { t } = useI18n()
  const c = t.calendar
  const areas = categories.filter(isPickableArea)
  return (
    <>
      {areas.length > 0 && (
        <div className="field">
          <span>{c.category}</span>
          <div className="row" role="radiogroup" aria-label={c.category}>
            {[null, ...areas].map((cat) => {
              const on = categoryId === (cat?.id ?? null)
              return (
                <button
                  key={cat?.id ?? 'none'}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  className={on ? 'chip on' : 'chip'}
                  onClick={() => onChange({ category_id: cat?.id ?? null })}
                >
                  {cat && <span className="dot-color" style={{ background: cat.color }} />}
                  {cat ? cat.name : c.noCategory}
                </button>
              )
            })}
          </div>
        </div>
      )}
      <div className="field">
        <span>{c.color}</span>
        <ColorPicker fewer={fewer} value={color} auto={autoColor} label={c.color} autoLabel={c.taskAutoColor} onChange={(x) => onChange({ color: x })} />
        <span className="muted small-text">{c.taskColorHint}</span>
      </div>
    </>
  )
}
