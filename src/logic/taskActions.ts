// Task actions. These functions only CALCULATE which tasks to create; the
// caller saves them with repo.createTasks() (or inside repo.ts).
import type { NewTask } from '../data/repo'
import type { Cycle, ISODate, Routine, Tactic, Task, SubjectItem } from '../data/types'
import { addDays, cyclePosition, daysBetween, mondayOf } from './weeks'

/** A tactic's schedule, or null when it has none (no days chosen). */
export function scheduleOf(tactic: Tactic): { days: number[]; time: string | null; hours: number | null } | null {
  const days = [...new Set(tactic.schedule_days ?? [])].filter((d) => d >= 1 && d <= 7).sort((a, b) => a - b)
  if (days.length === 0) return null
  return { days, time: tactic.schedule_time ?? null, hours: tactic.schedule_hours ?? null }
}

/** Before the cycle starts, week 1 is prepared this many days ahead. */
export const PREPARE_NEXT_WEEK_DAYS = 7

/**
 * Which weeks should have their blocks by now (decided with the owner): the
 * current week AND next week, always (so next week can be planned any day).
 * Before the cycle starts: week 1, from a week before.
 */
export function weeksToPrepare(cycle: Pick<Cycle, 'start_date' | 'length_weeks'>, today: ISODate): number[] {
  const pos = cyclePosition(cycle, today)
  if (pos.phase === 'after') return []
  if (pos.phase === 'before') return pos.daysUntilStart <= PREPARE_NEXT_WEEK_DAYS ? [1] : []
  const weeks = [pos.week]
  if (pos.week < cycle.length_weeks) weeks.push(pos.week + 1)
  return weeks
}

/** Key under which the cycle remembers a weekly routine's task: "week|r:routineId". */
export const routineKey = (week: number, routineId: string) => `${week}|r:${routineId}`

/**
 * TASKS THAT REPEAT EVERY WEEK: one task per active routine and week.
 * Like the tactics' blocks, what was created is remembered (`generated`), so a
 * task you delete doesn't come back and nothing is duplicated. A routine whose
 * day has already passed in a week (e.g. created on Wednesday for Monday)
 * starts the next week.
 */
export function planRoutines(
  cycleId: string,
  week: number,
  routines: Routine[],
  generated: Record<string, number>,
  dates: { weekStart: ISODate; today: ISODate },
): { tasks: NewTask[]; generated: Record<string, number> } {
  const next = { ...generated }
  const tasks: NewTask[] = []
  for (const r of routines) {
    const key = routineKey(week, r.id)
    if (!r.active || key in next) continue
    const when = routineDateInWeek(r, dates.weekStart)
    if (when === 'skip') continue // not one of its weeks (every 2 weeks / every month)
    const date = when
    if (date && date < dates.today) {
      next[key] = 0 // its day is gone this week
      continue
    }
    tasks.push({
      cycle_id: cycleId,
      week_number: week,
      title: r.title,
      tactic_id: r.tactic_id,
      planned_date: date,
      start_time: date ? r.start_time : null,
      planned_hours: r.planned_hours,
      kind: 'todo',
    })
    next[key] = 1
  }
  return { tasks, generated: next }
}

/**
 * The day a routine's task goes on in the week starting `weekStart`: its
 * weekday, null (no fixed day) or 'skip' when it doesn't happen that week
 * (every 2 weeks: the other weeks; every month: weeks without its day).
 */
export function routineDateInWeek(r: Routine, weekStart: ISODate): ISODate | null | 'skip' {
  if (r.every === 'month') {
    const day = r.month_day ?? 1
    for (let i = 0; i < 7; i++) {
      const d = addDays(weekStart, i)
      // Its day this month (31 → the last day of a shorter month).
      if (Number(d.slice(8)) === Math.min(day, lastDayOfMonth(d))) return d
    }
    return 'skip'
  }
  if (r.every === '2weeks' && r.start_week) {
    const weeks = Math.round(daysBetween(mondayOf(r.start_week), mondayOf(weekStart)) / 7)
    if (((weeks % 2) + 2) % 2 !== 0) return 'skip'
  }
  return r.weekday ? addDays(weekStart, r.weekday - 1) : null
}

const lastDayOfMonth = (d: ISODate) => new Date(Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)), 0)).getUTCDate()

/** Key under which the cycle remembers what it created: "week|tacticId". */
export const recurringKey = (week: number, tacticId: string) => `${week}|${tacticId}`

/**
 * AUTOMATIC BLOCKS for one week.
 *
 * Every ACTIVE tactic with a weekly frequency gets that many blocks per week,
 * all named like the tactic ("Run"), with no number (decided with the owner).
 *
 * `generated` remembers how many blocks the week + tactic should have, so that:
 *  - a block you DELETE is not created again;
 *  - RAISING the frequency adds only the extra blocks;
 *  - LOWERING it (or deactivating the tactic) removes the extra blocks that
 *    are still unused (`remove`; `unused` says which: not marked, nothing
 *    inside, no time logged, not changed by you, day not passed), never others.
 * The first time a week + tactic is seen, the tactic's BLOCKS already there
 * (e.g. made by hand) are counted, so nothing is duplicated. Tasks of the
 * tactic don't count: they are not blocks.
 *
 * SCHEDULED tactics (with days): task i goes on the i-th chosen day, at the
 * chosen time and duration, so it appears in the calendar by itself. Days
 * that have already passed (`today`) are skipped, so a tactic added
 * mid-week doesn't start with overdue tasks.
 *
 * Returns the tasks to create and the updated `generated` record.
 */
export function planRecurring(
  cycleId: string,
  week: number,
  tactics: Tactic[],
  weekTasks: Task[],
  generated: Record<string, number>,
  /** Monday of that week and today; needed to place scheduled tasks. */
  dates?: { weekStart: ISODate; today: ISODate },
  /** Extra checks (from storage) that a block is unused: no time logged, not changed by hand. */
  unused: (t: Task) => boolean = () => false,
): { tasks: NewTask[]; generated: Record<string, number>; remove: string[] } {
  const next = { ...generated }
  const tasks: NewTask[] = []
  const remove: string[] = []
  for (const tactic of tactics) {
    const freq = tactic.weekly_frequency
    if (freq === null || freq < 1) continue
    const key = recurringKey(week, tactic.id)
    const blocks = weekTasks.filter((t) => t.tactic_id === tactic.id && !t.block_id && isBlock(t, tactics))
    const target = tactic.active ? freq : 0
    // Fewer than before (or the tactic switched off): take away the extra unused ones.
    if (key in next && target < next[key]) {
      const today = dates?.today ?? ''
      const extra = blocks.length - target
      const candidates = blocks
        .filter(
          (t) =>
            t.status === 'todo' &&
            !(t.planned_date && t.planned_date < today) &&
            !weekTasks.some((x) => x.block_id === t.id) &&
            !t.actual_hours &&
            (t.title === tactic.name || isNumberedCopy(t.title, tactic.name)) &&
            unused(t),
        )
        // Undated first, then the latest days.
        .sort((a, b) => (a.planned_date ?? '9999').localeCompare(b.planned_date ?? '9999') * -1 || b.created_at.localeCompare(a.created_at))
      for (const t of candidates.slice(0, Math.max(0, extra))) remove.push(t.id)
      next[key] = target
      continue
    }
    if (!tactic.active) continue
    const already = next[key] ?? blocks.length
    const schedule = scheduleOf(tactic)
    for (let i = already + 1; i <= freq; i++) {
      const task: NewTask = {
        cycle_id: cycleId,
        week_number: week,
        title: tactic.name,
        tactic_id: tactic.id,
        kind: 'block',
      }
      const day = schedule?.days[i - 1]
      if (schedule && day && dates) {
        const date = addDays(dates.weekStart, day - 1)
        if (date < dates.today) continue // that day has passed
        Object.assign(task, { planned_date: date, start_time: schedule.time, planned_hours: schedule.hours })
      }
      tasks.push(task)
    }
    next[key] = Math.max(already, freq)
  }
  return { tasks, generated: next, remove }
}

/** An old block title "Name (2/5)" → "Name" (blocks are now named like their tactic). */
export function withoutNumber(title: string, tacticName: string): string | null {
  return isNumberedCopy(title, tacticName) ? tacticName : null
}

/** "Name (2/5)" → true for the tactic "Name". */
function isNumberedCopy(title: string, name: string): boolean {
  if (!title.startsWith(`${name} (`) || !title.endsWith(')')) return false
  const inside = title.slice(name.length + 2, -1) // "2/5"
  return /^\d+\/\d+$/.test(inside)
}

/**
 * When a tactic is renamed, the new title of one of its blocks: "Old" →
 * "New" and "Old (2/5)" → "New (2/5)". A block whose title you changed by
 * hand keeps it (null).
 */
export function renamedBlockTitle(title: string, oldName: string, newName: string): string | null {
  if (oldName === newName) return null
  if (title === oldName) return newName
  if (isNumberedCopy(title, oldName)) return newName + title.slice(oldName.length)
  return null
}

/**
 * Is this a BLOCK of the plan (created automatically from a tactic) rather
 * than a task you have to do? New items say so in `kind`. Older items (from
 * before blocks existed) are recognised by their title: the tactic's name,
 * or "Name (2/5)".
 */
export function isBlock(task: Task, tactics: Tactic[]): boolean {
  if (task.kind) return task.kind === 'block'
  const tactic = task.tactic_id ? tactics.find((t) => t.id === task.tactic_id) : undefined
  if (!tactic) return false
  return task.title === tactic.name || isNumberedCopy(task.title, tactic.name)
}

/** 0 = high, 1 = medium (or none), 2 = low. */
export const priorityRank = (task: Pick<Task, 'priority'>): number => (task.priority === 'high' ? 0 : task.priority === 'low' ? 2 : 1)

/** High priority first; the order is kept within the same priority. */
export const byPriority = <T extends Pick<Task, 'priority'>>(list: T[]): T[] => [...list].sort((a, b) => priorityRank(a) - priorityRank(b))

/**
 * By when: day first (no day last), then time (no time last: all day or
 * "some time that day"), then priority. Used by the Focus picker.
 */
export const byWhen = <T extends Pick<Task, 'priority' | 'planned_date' | 'start_time'>>(list: T[]): T[] =>
  [...list].sort(
    (a, b) =>
      (a.planned_date ?? '9999').localeCompare(b.planned_date ?? '9999') ||
      (a.start_time ?? '99').localeCompare(b.start_time ?? '99') ||
      priorityRank(a) - priorityRank(b),
  )

/** The tasks placed inside a block (what you will do in that session), high priority first. */
export const tasksInBlock = (blockId: string, tasks: Task[]): Task[] => byPriority(tasks.filter((t) => t.block_id === blockId))

/**
 * The subjects a task or block is for, so a block says what to study without
 * opening it: its own subject; if it has none, the subjects of the tasks
 * inside it (each once, in their order).
 */
export function subjectIdsOf(
  task: Pick<Task, 'subject_id' | 'subject_ids'>,
  inside: Pick<Task, 'subject_id' | 'subject_ids'>[] = [],
): string[] {
  const ids: string[] = []
  for (const x of [task, ...inside]) for (const id of ownSubjects(x)) if (!ids.includes(id)) ids.push(id)
  return ids
}

/** The subjects set on a task or block itself: subject_id first, then subject_ids. */
export function ownSubjects(task: Pick<Task, 'subject_id' | 'subject_ids'>): string[] {
  const ids: string[] = []
  for (const id of [task.subject_id, ...(task.subject_ids ?? [])]) if (id && !ids.includes(id)) ids.push(id)
  return ids
}

/** A block's subjects with topic and note (older blocks: built from subject_id + subject_ids). */
export function subjectItemsOf(task: Pick<Task, 'subject_id' | 'subject_ids' | 'topic_id' | 'exam_id' | 'subject_items'>): SubjectItem[] {
  if (task.subject_items) return task.subject_items
  return ownSubjects(task).map((subject_id, i) =>
    i === 0 ? { subject_id, topic_id: task.topic_id ?? null, exam_id: task.exam_id ?? null } : { subject_id },
  )
}

/** The fields to save for a block's list of subjects (the first one gets the hours). */
export function subjectItemsPatch(items: SubjectItem[]): Pick<Task, 'subject_items' | 'subject_id' | 'subject_ids' | 'topic_id' | 'exam_id'> {
  const first = items[0]
  const rest = items.slice(1).map((x) => x.subject_id).filter((id) => id !== first?.subject_id)
  return {
    subject_items: items.length ? items : null,
    subject_id: first?.subject_id ?? null,
    subject_ids: rest.length ? [...new Set(rest)] : null,
    topic_id: first?.topic_id ?? null,
    exam_id: first?.exam_id ?? null,
  }
}

/**
 * The fields to save for a list of subjects: the first is subject_id (its
 * topic/exam is kept only if it stays first), the rest subject_ids.
 */
export function subjectsPatch(
  task: Pick<Task, 'subject_id' | 'topic_id' | 'exam_id'>,
  ids: string[],
): Pick<Task, 'subject_id' | 'subject_ids' | 'topic_id' | 'exam_id' | 'subject_items'> {
  const first = ids[0] ?? null
  const same = first === (task.subject_id ?? null)
  return {
    subject_id: first,
    subject_ids: ids.length > 1 ? ids.slice(1) : null,
    subject_items: null,
    topic_id: same ? (task.topic_id ?? null) : null,
    exam_id: same ? (task.exam_id ?? null) : null,
  }
}

/** A task written inside a session: its title and, if chosen, its own subject and topic/exam. */
export interface InsideItem {
  title: string
  /** Missing = the session's subject (and topic/exam); null = no subject. */
  subject_id?: string | null
  topic_id?: string | null
  exam_id?: string | null
}

/**
 * The tasks written inside a new session (calendar → "Session with several
 * tasks"): normal to-dos of the same week and day, with the session's goal.
 * Each one can have its own subject (a session can mix subjects); without
 * one it takes the session's. Empty lines are skipped.
 */
export function insideTasks(session: Task, items: (string | InsideItem)[]): NewTask[] {
  return items
    .map((x) => (typeof x === 'string' ? { title: x } : x))
    .map((x) => ({ ...x, title: x.title.trim() }))
    .filter((x) => x.title)
    .map((x) => {
      const own = x.subject_id !== undefined
      return {
        cycle_id: session.cycle_id,
        week_number: session.week_number,
        title: x.title,
        tactic_id: session.tactic_id,
        planned_date: session.planned_date,
        subject_id: own ? x.subject_id! : (session.subject_id ?? null),
        topic_id: own ? (x.topic_id ?? null) : (session.topic_id ?? null),
        exam_id: own ? (x.exam_id ?? null) : (session.exam_id ?? null),
        block_id: session.id,
        kind: 'todo' as const,
      }
    })
}

/** The blocks a task can go in: blocks of its cycle week, by day and time. */
export function blocksForTask(task: Task, tasks: Task[], tactics: Tactic[]): Task[] {
  return tasks
    .filter((b) => b.id !== task.id && b.cycle_id === task.cycle_id && b.week_number === task.week_number && isBlock(b, tactics))
    .sort((a, b) => (a.planned_date ?? '9').localeCompare(b.planned_date ?? '9') || (a.start_time ?? '').localeCompare(b.start_time ?? ''))
}

/**
 * Tasks that can be put inside `block`: open to-dos (not blocks) of the same
 * cycle week that aren't in another block yet (a link to a block that no
 * longer exists counts as free).
 */
export function attachableTasks(block: Task, tasks: Task[], tactics: Tactic[]): Task[] {
  const ids = new Set(tasks.map((t) => t.id))
  return byPriority(tasks).filter(
    (t) =>
      t.id !== block.id &&
      t.cycle_id === block.cycle_id &&
      t.week_number === block.week_number &&
      t.status === 'todo' &&
      !isBlock(t, tactics) &&
      (!t.block_id || !ids.has(t.block_id)),
  )
}

/**
 * PASSING OPEN TASKS ON (the one way, decided with the owner): the open tasks
 * you can pass to another week. Blocks are not: each week gets its own.
 */
export const openToPass = (tasks: Task[], tactics: Tactic[] = []): Task[] => tasks.filter((t) => t.status === 'todo' && !isBlock(t, tactics))

/**
 * The fresh copy of a task passed on to `week`: same details, but no day,
 * time or block (you place it again). The original stays in its week as ✗
 * (Planning) with `moved_to_week` (repo.passTasksToWeek).
 */
export function passedCopy(t: Task, week: number): NewTask {
  return {
    cycle_id: t.cycle_id,
    week_number: week,
    title: t.title,
    tactic_id: t.tactic_id,
    planned_date: null,
    start_time: null,
    planned_hours: t.planned_hours,
    actual_hours: null,
    status: 'todo',
    miss_reason: null,
    notes: t.notes,
    subject_id: t.subject_id ?? null,
    topic_id: t.topic_id ?? null,
    exam_id: t.exam_id ?? null,
    project_id: t.project_id ?? null,
    priority: t.priority ?? null,
    category_id: t.category_id ?? null,
    color: t.color ?? null,
    kind: 'todo',
  }
}

/**
 * "Aplicar cambios" on a tactic (Goals), for one week: its blocks that have
 * NOT STARTED (to do, day not passed, nothing inside, no time logged, no
 * pomodoros — `busy`) follow the tactic as it is now:
 *  - as many as its times per week (minus the started ones): extra ones go,
 *    missing ones are made; a tactic switched off keeps none of them;
 *  - with a schedule, they go on its days from today on (not on a day a
 *    started block already takes), at its time and duration.
 * Started blocks are never touched. Titles are kept.
 */
export function applyTacticPlan(
  cycleId: string,
  week: number,
  tactic: Tactic,
  tactics: Tactic[],
  weekTasks: Task[],
  dates: { weekStart: ISODate; today: ISODate },
  busy: (t: Task) => boolean = () => false,
): { update: { id: string; patch: Partial<Task> }[]; remove: string[]; create: NewTask[]; target: number } {
  const blocks = weekTasks.filter((t) => t.tactic_id === tactic.id && !t.block_id && isBlock(t, tactics))
  const notStarted = (t: Task) =>
    t.status === 'todo' &&
    !(t.planned_date && t.planned_date < dates.today) &&
    !weekTasks.some((x) => x.block_id === t.id) &&
    !t.actual_hours &&
    !busy(t)
  const free = blocks.filter(notStarted).sort((a, b) => a.created_at.localeCompare(b.created_at))
  const fixed = blocks.filter((t) => !notStarted(t))
  const wanted = !tactic.active ? 0 : tactic.weekly_frequency && tactic.weekly_frequency > 0 ? tactic.weekly_frequency : blocks.length
  const needed = Math.max(0, wanted - fixed.length)
  const keep = free.slice(0, needed)
  const remove = free.slice(needed).map((t) => t.id)
  const create: NewTask[] = []
  for (let i = keep.length; i < needed; i++) create.push({ cycle_id: cycleId, week_number: week, title: tactic.name, tactic_id: tactic.id, kind: 'block' })
  const update: { id: string; patch: Partial<Task> }[] = []
  const schedule = scheduleOf(tactic)
  if (schedule) {
    const taken = new Set(fixed.map((t) => t.planned_date).filter(Boolean))
    const days = schedule.days.map((d) => addDays(dates.weekStart, d - 1)).filter((d) => d >= dates.today && !taken.has(d))
    const place = (i: number): Partial<Task> =>
      days[i]
        ? { planned_date: days[i], start_time: schedule.time, planned_hours: schedule.hours, end_date: null }
        : { planned_date: null, start_time: null, planned_hours: schedule.hours, end_date: null }
    keep.forEach((t, i) => {
      const patch = place(i)
      const same = t.planned_date === patch.planned_date && (t.start_time ?? null) === patch.start_time && (t.planned_hours ?? null) === patch.planned_hours && !t.end_date
      if (!same) update.push({ id: t.id, patch })
    })
    create.forEach((task, i) => {
      const p = place(keep.length + i)
      Object.assign(task, { planned_date: p.planned_date, start_time: p.start_time, planned_hours: p.planned_hours })
    })
  }
  return { update, remove, create, target: wanted }
}
