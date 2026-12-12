// Colour areas for the calendar (decided with the owner):
//   - Tasks and blocks of the plan take the colour of their GOAL (as before).
//   - Fixed areas, always there (rename/recolour, never delete):
//       Uni (classes), Day to day, Travel, plus Exams and Deadlines.
//   - You can add more areas (Gym, Run…) and give any event one of them.
//   - Exams (quiz, midterm, final…) are always the Exams colour; deliverables,
//     projects, group work, assignments and "deadline" events the Deadlines
//     colour, so they stand out. All subjects share Uni; the title names it.
// Areas are stored as event categories; a fixed one has `fixed` set.
// Pure functions, tested in areas.test.ts.
import type { CalendarEvent, EventCategory, FixedArea } from '../data/types'

/**
 * The fixed areas created at start. "exam" is no longer created: exams,
 * quizzes, projects and deliverables all go to "deadline" (shown as
 * "Deadlines"). An old "exam" area stays in the data but is hidden.
 */
export const FIXED_AREAS: FixedArea[] = ['uni', 'daily', 'travel', 'deadline']
export type { FixedArea }

/** Default colours, chosen apart from the first goal colours (blue, orange, green). */
export const AREA_DEFAULT_COLORS: Record<FixedArea, string> = {
  uni: '#6250d6', // violet
  daily: '#0891b2', // teal
  travel: '#e87ba4', // pink
  exam: '#e34948', // red
  deadline: '#eda100', // amber
}

/** Exams and Deadlines are given automatically; you don't pick them for an event. */
export const isPickableArea = (c: EventCategory): boolean => c.fixed !== 'exam' && c.fixed !== 'deadline'

/** The colour of each fixed area (yours if you changed it, else the default). */
export function areaColors(categories: EventCategory[]): Record<FixedArea, string> {
  const result = { ...AREA_DEFAULT_COLORS }
  for (const c of categories) if (c.fixed && c.fixed in result) result[c.fixed] = c.color
  return result
}

/**
 * An event's colour: its own colour if you gave it one, else its area,
 * else the older chosen colour, else by type (class → Uni, deadline →
 * Deadlines). null = plain grey.
 */
export function resolveEventColor(event: CalendarEvent, categories: EventCategory[], areas = areaColors(categories)): string | null {
  if (event.custom_color) return event.custom_color
  const category = event.category_id ? categories.find((c) => c.id === event.category_id) : undefined
  if (category) return category.color
  if (event.color) return event.color
  if (event.kind === 'class') return areas.uni
  if (event.kind === 'deadline') return areas.deadline
  return null
}

/** The fixed areas that are missing (to be created, e.g. on first start). */
export const missingFixedAreas = (categories: EventCategory[]): FixedArea[] =>
  FIXED_AREAS.filter((a) => !categories.some((c) => c.fixed === a))

// ---------- show / hide groups in the calendar ----------
// Groups (decided with the owner): one per goal (its tasks and blocks),
// Uni (classes and Uni events), Exams (exams and deadlines), one per other
// area (Day to day, Travel, yours: its events, tasks and blocks) and the
// Rest (no goal and no area). An area wins over the goal.

/** "goal:<id>", "uni", "exams", "area:<id>" (one of your other areas) or "rest". */
export type CalendarGroup = `goal:${string}` | 'uni' | 'exams' | `area:${string}` | 'rest'

/** The show/hide group of an area: Uni and Deadlines have their own, the rest one each. */
export function groupOfArea(category: EventCategory): CalendarGroup {
  if (category.fixed === 'uni') return 'uni'
  if (category.fixed === 'exam' || category.fixed === 'deadline') return 'exams'
  return `area:${category.id}`
}

/**
 * A task's or block's colour (decided with the owner): its own colour, else
 * its area's, else its goal's (`goalColor`), else grey.
 */
export function resolveTaskColor(
  task: { color?: string | null; category_id?: string | null },
  goalColor: string | null,
  categories: EventCategory[],
  fallback: string,
): string {
  if (task.color) return task.color
  const category = task.category_id ? categories.find((c) => c.id === task.category_id) : undefined
  if (category) return category.color
  return goalColor ?? fallback
}

/** The group a calendar item belongs to. `goalOfTactic`: tactic id → goal id. */
export function groupOfItem(
  item: { kind: 'task' | 'event'; task?: { tactic_id: string | null; category_id?: string | null }; event?: CalendarEvent },
  goalOfTactic: Map<string, string>,
  categories: EventCategory[],
): CalendarGroup {
  if (item.kind === 'task') {
    // A task with an area goes with that area; else with its goal.
    const area = item.task?.category_id ? categories.find((c) => c.id === item.task!.category_id) : undefined
    if (area) return groupOfArea(area)
    const goal = item.task?.tactic_id ? goalOfTactic.get(item.task.tactic_id) : undefined
    return goal ? `goal:${goal}` : 'rest'
  }
  const e = item.event!
  if (e.id.startsWith('exam:')) return 'exams'
  const category = e.category_id ? categories.find((c) => c.id === e.category_id) : undefined
  if (category) return groupOfArea(category)
  if (e.kind === 'deadline') return 'exams'
  if (e.kind === 'class') return 'uni'
  return 'rest'
}
