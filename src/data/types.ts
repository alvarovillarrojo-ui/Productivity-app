// The shapes of everything the app stores.
import type { FocusSettings, FocusState } from '../logic/focus'
import type { FocusBlockSettings } from '../logic/focusBlock'
//
// Conventions used everywhere:
// - `id` values are random text UUIDs (e.g. "3f2b…"). Text ids never clash when
//   data is imported or restored, and they will work with a cloud database later.
// - Calendar dates are plain text "YYYY-MM-DD" in local time (e.g. "2026-11-09").
//   No time zone, so a task never slips to the previous day.
// - Timestamps (`created_at`, `updated_at`) are full ISO strings with time.

/** A calendar date as text: "YYYY-MM-DD". */
export type ISODate = string

export type CycleStatus = 'planning' | 'active' | 'closed'
/**
 * todo = not done yet · done = done (counts 1) · partial = only the minimum
 * version was done (counts ½) · missed = not done (counts 0).
 */
export type TaskStatus = 'todo' | 'done' | 'partial' | 'missed'

/** Why a task failed (✗): Planning · Unforeseen · Energy · Meaning (P/I/E/S). */
export const MISS_CAUSES = ['planning', 'unforeseen', 'energy', 'meaning'] as const
export type MissCause = (typeof MISS_CAUSES)[number]

/** A 12-week period (or another length) with its own goals. */
export interface Cycle {
  id: string
  name: string
  /** Always a Monday. Week 1 starts on this date. */
  start_date: ISODate
  /** Number of weeks, normally 12. */
  length_weeks: number
  status: CycleStatus
  /** Private long-term vision. Never exported unless the user asks. */
  vision: string | null
  notes: string
  /**
   * How many recurring tasks were created automatically, per "week|tacticId"
   * (see logic/taskActions.ts). Missing in data from v0.1 = nothing yet.
   */
  recurring_generated?: Record<string, number>
  /** The Sunday planner, per week number ("3"): reflection and when it was planned. */
  week_reviews?: Record<string, WeekReview>
  created_at: string
  updated_at: string
}

/** Day → Week (the Sunday planner) for one week of a cycle. */
export interface WeekReview {
  /** What went well / what to change, written when the week ends. */
  note: string
  /** When this week was planned (ISO time), or null if not yet. */
  planned_at: string | null
}

/** Something you want to achieve in a cycle, e.g. "Fitness". */
export interface Goal {
  id: string
  cycle_id: string
  name: string
  description: string
  /** Hours per week you aim for. */
  weekly_hours_target: number
  /** Hours per week that still count as "acceptable". Optional. */
  weekly_hours_minimum: number | null
  /** Display order (0, 1, 2…). */
  sort_order: number
  /** Colour in the calendar and charts ("#2a78d6"); missing = automatic by order. */
  color?: string | null
}

/** A repeatable action that moves a goal forward, e.g. "Run 3x per week". */
export interface Tactic {
  id: string
  goal_id: string
  name: string
  description: string
  /** Inactive tactics stay in history but are hidden from new tasks. */
  active: boolean
  /** How many times per week, e.g. 3. Null = no fixed frequency. */
  weekly_frequency: number | null
  /**
   * Optional schedule (v0.2): the weekdays (1 = Mon … 7 = Sun) its tasks go
   * on, at `schedule_time` ("HH:MM") for `schedule_hours` hours. With a
   * schedule, times per week = number of days, and the weekly tasks appear
   * in the calendar on their own.
   */
  schedule_days?: number[] | null
  schedule_time?: string | null
  schedule_hours?: number | null
  /** The minimum version, e.g. "20 min easy". Doing only this counts ½. */
  minimum_version?: string | null
  /** Show this tactic's open blocks on Home → "Still open this week" (e.g. runs). */
  show_on_home?: boolean
  /** Its blocks are only in the calendar: not marked in Closing, not in execution % (they still add hours). */
  not_counted?: boolean
  /** Display order (0, 1, 2…). */
  sort_order: number
}

export const TASK_PRIORITIES = ['high', 'medium', 'low'] as const
export type TaskPriority = (typeof TASK_PRIORITIES)[number]

/** One item on a weekly to-do list. */
/** One subject of a block: what you study, which topic or exam, and a note. */
export interface SubjectItem {
  subject_id: string
  topic_id?: string | null
  exam_id?: string | null
  note?: string
}

export interface Task {
  id: string
  cycle_id: string
  /** 1 to cycle.length_weeks. */
  week_number: number
  title: string
  /** Null = "Other": shown, but not counted in execution %. */
  tactic_id: string | null
  planned_date: ISODate | null
  /** Start time "HH:MM" in the calendar (v0.2). Missing/null = not placed at a time. */
  start_time?: string | null
  planned_hours: number | null
  actual_hours: number | null
  status: TaskStatus
  /** For a missed task: why (a MissCause), or null if not given. */
  miss_reason: string | null
  /** The subject studied in this task (Students tab), if any. */
  subject_id?: string | null
  /**
   * A block's OTHER subjects (a session can mix them): shown in calendars
   * and Focus with subject_id. Hours still count for subject_id.
   */
  subject_ids?: string[] | null
  /**
   * A block's subjects as the owner lists them, each with its topic/exam and
   * a note for that session. When set, subject_id/topic_id/exam_id = the
   * first one and subject_ids = the rest (kept in sync by subjectItemsPatch).
   */
  subject_items?: SubjectItem[] | null
  /**
   * A block that lasts several days in a row: its last day (after
   * planned_date, inclusive). It shows on each day in "All day" and still
   * counts once (by planned_date).
   */
  end_date?: ISODate | null
  /** Within that subject: the topic, or the exam/project, it was for (one of them). */
  topic_id?: string | null
  exam_id?: string | null
  /**
   * block = a session of the plan, created automatically from a tactic: it
   * lives in the calendar and is marked in the night closing.
   * todo = something you have to do (tasks you add). See logic/taskActions.
   */
  kind?: 'block' | 'todo'
  /** For a task: the block (plan session) it will be done in, if any. */
  block_id?: string | null
  /** A step of this project (Projects tab), if any. */
  project_id?: string | null
  /** high / medium / low. Missing or null = medium. */
  priority?: TaskPriority | null
  /** Its area (`categories`, e.g. Uni, Gym): colour and show/hide group. Missing = none. */
  category_id?: string | null
  /** Your own colour for this task or block; wins over its area and goal. */
  color?: string | null
  /**
   * Passed on to this week (decided with the owner): a fresh copy lives
   * there, and this one stays here as ✗ (Planning). Not counted again as a
   * project step.
   */
  moved_to_week?: number | null
  notes: string
  created_at: string
  updated_at: string
}

/**
 * The 7 habits of highly effective people (Stephen Covey), used as habit
 * categories. "saw" = Sharpen the saw (body, mind, heart, spirit).
 */
export const HABIT_CATEGORIES = [
  'proactive',
  'end_in_mind',
  'first_things',
  'win_win',
  'understand',
  'synergize',
  'saw',
] as const
export type HabitCategory = (typeof HABIT_CATEGORIES)[number]

/**
 * A habit you want to build, set up the "Atomic Habits" way (James Clear).
 * Habits don't belong to a cycle: they continue from one cycle to the next.
 * Only `name`, `category` and `days` are required; the rest are prompts.
 */
export interface Habit {
  id: string
  name: string
  category: HabitCategory
  /** Identity: "I am someone who…" */
  identity: string
  /** Law 1, make it obvious: "I will [habit] at [time] in [place]". */
  intention: string
  /** Law 1, habit stacking: "After [current habit], I will [new habit]". */
  stack: string
  /** Law 2, make it attractive: something you enjoy paired with it. */
  attractive: string
  /** Law 3, make it easy: the 2-minute version. */
  two_minute: string
  /** Law 4, make it satisfying: the reward. */
  reward: string
  /** Weekdays it is planned on: 1 = Monday … 7 = Sunday. */
  days: number[]
  /** Paused habits are hidden from Home and not scored. */
  active: boolean
  /** First day it counts (no misses before this). */
  start_date: ISODate
  sort_order: number
  created_at: string
  updated_at: string
}

/** "Done" mark for a habit on one day. Id is "habitId|date" (one per day). */
export interface HabitCheck {
  id: string
  habit_id: string
  date: ISODate
}

export const EVENT_KINDS = ['class', 'deadline', 'other'] as const
export type EventKind = (typeof EVENT_KINDS)[number]

/** How often something repeats: every week, every 2 weeks or every month (same day of the month). */
export const REPEAT_EVERY = ['week', '2weeks', 'month'] as const
export type RepeatEvery = (typeof REPEAT_EVERY)[number]

/**
 * Something in the calendar that isn't a task: a class, an exam, a meeting.
 * No times = all day. A weekly event repeats every week on the same weekday
 * (until `repeat_until`, or forever).
 */
export interface CalendarEvent {
  id: string
  title: string
  date: ISODate
  /** "HH:MM", or null for an all-day event. */
  start_time: string | null
  end_time: string | null
  /** Repeats (how often: `repeat_every`), until `repeat_until` or forever. */
  repeat_weekly: boolean
  repeat_until: ISODate | null
  /** When it repeats: every week (missing), every 2 weeks or every month. */
  repeat_every?: RepeatEvery | null
  notes: string
  /** Id from an imported .ics file, so importing it again updates instead of duplicating. */
  ics_uid?: string | null
  /** Colour in the calendar ("#0891b2"); missing = grey. */
  color?: string | null
  /**
   * What it is: a class, a deadline (exam, deliverable…) or other. Only
   * deadlines appear in the deadlines radar. Missing = other.
   */
  kind?: EventKind
  /** Its colour category (e.g. "Uni", "Gym"); its colour wins over `color`. */
  category_id?: string | null
  /** Your own colour for this one event; wins over its area and its type. */
  custom_color?: string | null

  created_at: string
  updated_at: string
}

/** A fixed colour area (see logic/areas.ts). */
export type FixedArea = 'uni' | 'daily' | 'travel' | 'exam' | 'deadline'

/** A named colour area for calendar events, e.g. "Uni" = violet, "Gym" = green. */
export interface EventCategory {
  id: string
  name: string
  color: string
  sort_order: number
  /** Set on the fixed areas (Uni, Day to day, Travel, Exams, Deadlines): they can't be deleted. */
  fixed?: FixedArea | null
}

/** One focus (pomodoro) session, finished or stopped early. */
export interface FocusSession {
  id: string
  /** The task worked on (null = free focus). */
  task_id: string | null
  /** Kept so the log still reads well if the task is deleted. */
  task_title: string
  date: ISODate
  started_at: string
  minutes: number
  /** true = a full pomodoro; false = stopped early. */
  completed: boolean
  /** Added by hand (done without the timer). */
  manual?: boolean
  /** For a free focus (no task): the subject studied, if chosen. */
  subject_id?: string | null
  /** …and the topic or exam/project within it. */
  topic_id?: string | null
  exam_id?: string | null
  /**
   * On a block of several subjects: subject_id is the one you were on, and
   * these minutes count for it (not for the block's first subject).
   */
  own_subject?: boolean
}

/** Study time logged by hand (no task, no pomodoro), e.g. 1.5 h on a topic. */
export interface StudyLog {
  id: string
  subject_id: string
  /** The topic, or the exam/project, it was for (or neither). */
  topic_id: string | null
  exam_id: string | null
  date: ISODate
  hours: number
  note: string
  created_at: string
}

/** The opening/closing record of one day. */
export interface DayEntry {
  /** The day itself is the key: one entry per date. */
  date: ISODate
  /** Today's must-do task (id), chosen in the opening. */
  must_do: string | null
  /** "Planned or reactive?" answer of the opening. */
  mode: 'planned' | 'reactive' | null
  /** One line from the closing: what went well / what got in the way. */
  reflection: string
  opened_at: string | null
  closed_at: string | null
}

/** A subject you study (Students tab). Not tied to a cycle. */
export interface Subject {
  id: string
  name: string
  /** Colour ("#2a78d6"); null = automatic by order. */
  color: string | null
  /** Free text: professor, room, credits, links… */
  info: string
  /** Study hours you aim for per week (null = none). */
  weekly_hours_target: number | null
  /** Finished subjects can be archived (hidden from the overview). */
  archived: boolean
  /**
   * How this subject is studied, in order (e.g. "1ª vuelta", "Repaso",
   * "Simulacro"). Each topic ticks the phases it has done (logic/examPlan.ts).
   * Missing/empty = no phases: the topic's status is set by hand.
   */
  phases?: StudyPhase[] | null
  sort_order: number
  created_at: string
  updated_at: string
}

/** One phase of studying a subject's topics. */
export interface StudyPhase {
  id: string
  name: string
  /** Share of a topic's work, in % (null = the phases without one share what is left equally). */
  weight: number | null
  /** What this phase is (e.g. "read and underline"); missing = nothing written. */
  description?: string | null
}

/** Something still weak in a topic, jotted down while studying. */
export interface WeakPoint {
  id: string
  text: string
  created_at: string
  resolved: boolean
}

export type TopicStatus = 'todo' | 'progress' | 'mastered'

/** A topic of a subject, e.g. "DCF valuation". */
export interface Topic {
  id: string
  subject_id: string
  name: string
  status: TopicStatus
  /** Marked as difficult (what still needs extra work). */
  difficult: boolean
  notes: string
  sort_order: number
  /** Ids of the subject's phases already done (unknown ids are ignored). */
  phases_done?: string[] | null
  /** Ids of the phases half done (never also in phases_done); they count half. */
  phases_half?: string[] | null
  /** Hours you think the whole topic needs, all phases included. */
  estimated_hours?: number | null
  /** Expected hours per phase (phase id → hours); a phase listed here overrides its share of estimated_hours. */
  phase_hours?: Record<string, number> | null
  /** Notes per phase (phase id → text). */
  phase_notes?: Record<string, string> | null
  /** Weak points of this topic. */
  weak_points?: WeakPoint[] | null
}

export const EXAM_KINDS = ['quiz', 'midterm', 'final', 'assignment', 'project', 'group', 'other'] as const
export type ExamKind = (typeof EXAM_KINDS)[number]

/** One more date of a project or group work, e.g. "Presentation". */
export interface Deliverable {
  id: string
  title: string
  date: ISODate
  /** "HH:MM", or null = no time. */
  start_time: string | null
  /** How long it lasts in the calendar, in hours (missing = 1 h). */
  duration_hours?: number | null
}

/** An exam or graded deliverable of a subject. Shown in the calendar. */
export interface Exam {
  id: string
  subject_id: string
  kind: ExamKind
  title: string
  date: ISODate
  start_time: string | null
  /** Share of the final grade, in % (null = unknown). */
  weight: number | null
  /** Grade obtained, 0–10 (null = not yet). */
  grade: number | null
  notes: string
  /**
   * Projects and group work: more dates besides the main one (e.g. hand in
   * the report, then present it). Each shows in the calendar and the radar.
   */
  deliverables?: Deliverable[]
  /** The topics this exam covers (missing/empty = all the subject's topics). */
  topic_ids?: string[] | null
  /** Be ready this many days before the exam (missing = 3). */
  ready_days_before?: number | null
  /** How long it lasts in the calendar, in hours (missing = 1 h). */
  duration_hours?: number | null
  created_at: string
  updated_at: string
}

/** Any project in your life, with steps (tasks), progress and links (logic/projects.ts). */
export interface Project {
  id: string
  name: string
  notes: string
  status: 'active' | 'done'
  /** Its own deadline: shown in the calendar and the deadlines radar. */
  deadline: ISODate | null
  /** A subject, and one of its exams/projects (class work), if any. */
  subject_id: string | null
  exam_id: string | null
  /** A tactic of a 12-week goal: its steps then count in that goal's execution %. */
  tactic_id: string | null
  /** Progress set by hand (0–100); null = from the steps. */
  manual_progress: number | null
  sort_order: number
  created_at: string
  updated_at: string
}

/**
 * A task that repeats every week (e.g. "Do the laundry", Sunday 10:00).
 * Each week of the active cycle it creates one normal task by itself.
 */
export interface Routine {
  id: string
  title: string
  /** null = "Other" (doesn't count in execution %). */
  tactic_id: string | null
  /** 1 = Monday … 7 = Sunday; null = no fixed day (just "this week"). */
  weekday: number | null
  start_time: string | null
  planned_hours: number | null
  /** Every week (missing), every 2 weeks or every month. */
  every?: RepeatEvery | null
  /** Every month: the day of the month (1–31; a short month uses its last day). */
  month_day?: number | null
  /** Every 2 weeks: the Monday of a week it happens in. */
  start_week?: ISODate | null
  /** Paused routines create nothing. */
  active: boolean
  created_at: string
}

/** Something jotted down on Home to deal with later (in Day → Opening / Closing). */
export interface InboxItem {
  id: string
  text: string
  created_at: string
}

/** A reminder for a day (logic/reminders.ts): made on Home, seen in Day, Home and the calendar. */
export interface Reminder {
  id: string
  text: string
  date: ISODate
  /** "HH:MM", or null = any time that day. */
  time: string | null
  /** Start showing it this many days before its date (0 = only that day). */
  days_before: number
  /** When it was ticked done (ISO time), or null. */
  done_at: string | null
  created_at: string
  updated_at: string
}

/** All user data in one object: what a backup contains. */
export interface AllData {
  cycles: Cycle[]
  goals: Goal[]
  tactics: Tactic[]
  tasks: Task[]
  habits: Habit[]
  habit_checks: HabitCheck[]
  events: CalendarEvent[]
  focus_sessions: FocusSession[]
  days: DayEntry[]
  subjects: Subject[]
  topics: Topic[]
  exams: Exam[]
  /** Added in v0.6 (older backups: none). */
  categories: EventCategory[]
  /** Added in v0.6 (older backups: none). */
  study_logs: StudyLog[]
  /** Added in v0.7 (older backups: none). */
  inbox: InboxItem[]
  /** Added in v0.7 (older backups: none). */
  routines: Routine[]
  /** Added in v0.7 (older backups: none). */
  projects: Project[]
  /** Added in v0.8 (older backups: none). */
  reminders: Reminder[]
}

/**
 * Device-specific settings, stored as key/value pairs.
 * They are NOT part of backups (e.g. a backup folder only exists on this laptop).
 */
export interface SettingValues {
  /** ISO timestamp of the last full backup. */
  lastBackupAt: string
  /** The folder chosen for backups (File System Access API handle). */
  backupDirHandle: FileSystemDirectoryHandle
  /** On this device: save a backup into that folder by itself once a day. */
  autoBackup: boolean
  /** Result of the last persistent-storage request. */
  storagePersisted: PersistStatus
  /** Unfinished setup wizard, so closing the browser doesn't lose it. */
  wizardDraft: unknown
  /** The pomodoro timer in progress (logic/focus.ts). */
  focusTimer: FocusState | null
  /** Pomodoro lengths chosen on this device. */
  focusSettings: FocusSettings
  /** Waking hours used to calculate free time ("HH:MM"). */
  dayWindow: { start: string; end: string }
  /** Average grade you aim for (Students tab), e.g. 9. */
  gradeGoal: number
  /** Calendar groups hidden on this device (logic/areas.ts CalendarGroup). */
  calendarHidden: string[]
  /** How far ahead "Upcoming class works" looks, in days (null = all). */
  worksRange: number | null
  /** Filters of Home → "What's coming" (logic/upcoming.ts). */
  /** The sound when a pomodoro or break ends. */
  focusSound: FocusSound
  /** Students tab: the period whose study hours are shown. */
  studyRange: 'week' | 'cycle' | 'all'
  /** Hours shown in the calendar's week view (widened if something is earlier/later). */
  calendarHours: { start: number; end: number }
  /** The exam period: hours you can study (logic/examPlan.ts). */
  examPeriod: ExamPeriod
  upcomingFilter: { range: number | null; types: ('exam' | 'quiz' | 'work' | 'project' | 'deadline')[]; subjectId: string | null; goalId: string | null; v?: number }
  /** Colours of exams, quizzes and class works (calendar, "what's coming"); missing = defaults. */
  deadlineColors: Partial<Record<'exam' | 'quiz' | 'work', string>>
  /** Sites blocked or delayed during a focus round (logic/focusBlock.ts, the extension). */
  focusBlock: FocusBlockSettings
  /** The notepad under the calendar. */
  calendarNotes: string
}
export type SettingKey = keyof SettingValues

/** The exam period settings (Students → Exam period). */
export interface ExamPeriod {
  /** From this day on you study for exams (null = from today). */
  start: ISODate | null
  /** Study hours a day, Monday–Friday and Saturday–Sunday. */
  weekday_hours: number
  weekend_hours: number
  /** Days with other hours, e.g. { "2026-12-24": 0 }. */
  exceptions: Record<ISODate, number>
  /** Share of planned hours you really study, 0–1 (null = from your execution). */
  margin: number | null
}

/** The end-of-pomodoro sound (components/sound.ts). */
export type SoundTone = 'chime' | 'bell' | 'soft' | 'digital' | 'off'
export interface FocusSound {
  tone: SoundTone
  /** 0–100 */
  volume: number
  /** How many times it plays (1–5). */
  repeat: number
}

export type PersistStatus = 'granted' | 'not-granted' | 'unsupported'
