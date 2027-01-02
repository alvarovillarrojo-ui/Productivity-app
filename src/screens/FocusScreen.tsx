// Focus: a pomodoro timer for one task.
//   - choose a task of this week (all, only study tasks, or one goal's), one
//     of today's calendar events, or free focus; #/focus?task=<id> preselects it
//   - the chosen task's subject (and topic/exam) can be set here, so its
//     pomodoros count as study hours
//   - 25 min focus → 5 min break (15 every 4th); lengths can be changed
//   - a finished round adds its minutes to the task's actual hours and asks
//     whether the task is done; stopping early saves the minutes done so far
//   - today's sessions and totals
// The timer itself runs in FocusRunner, so it keeps going on other screens.
import { canFloat, openFloatingTimer } from '../components/FloatingTimer'
import { BigNote, WeakPointInput } from '../components/StudyPhases'
import TextField from '../components/TextField'
import TaskWindow from '../components/TaskWindow'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import * as repo from '../data/repo'
import { useActiveCycle, useGoals, useTactics, useWeekTasks } from '../data/hooks'
import { useLive } from '../data/useLive'
import type { Exam, FocusSession, Subject, SubjectItem, Tactic, Task, Topic } from '../data/types'
import { useI18n } from '../i18n'
import NumberField from '../components/NumberField'
import Modal from '../components/Modal'
import { DateInput, TimeInput } from '../components/DateTimeInput'
import { useFocusState, useNow } from '../components/FocusRunner'
import { unlockSound } from '../components/sound'
import SubjectSelect from '../components/SubjectSelect'
import StudyTargetSelect, { type StudyTarget } from '../components/StudyTargetSelect'
import {
  DEFAULT_FOCUS_SETTINGS,
  focusMinutesDone,
  formatClock,
  isPaused,
  isRunning,
  manualStarts,
  pause,
  phaseMinutes,
  remainingMs,
  resume,
  startFocus,
  type FocusSettings,
} from '../logic/focus'
import { formatHours } from '../logic/metrics'
import { byPriority, byWhen, isBlock, subjectIdsOf, subjectItemsOf, subjectItemsPatch, tasksInBlock } from '../logic/taskActions'
import { calendarItems, fromMinutes } from '../logic/calendar'
import { useCalendarEvents } from '../components/useCalendarEvents'
import { reminderIdOfEvent } from '../logic/reminders'
import { addDays, defaultWeek, mondayOf, todayISO } from '../logic/weeks'

export default function FocusScreen() {
  const { t, date } = useI18n()
  const f = t.focus
  const now = useNow()
  const today = todayISO()
  const [params] = useSearchParams()
  const state = useFocusState()
  const settings = useLive(repo.getFocusSettings, [], DEFAULT_FOCUS_SETTINGS)
  const cycle = useActiveCycle() ?? null
  const weekTasks = useWeekTasks(cycle?.id, cycle ? defaultWeek(cycle, today) : 0)
  const goals = useGoals(cycle?.id)
  const tactics = useTactics(cycle?.id)
  const { events, subjectOfEvent } = useCalendarEvents()
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  const subjectName = (id: string) => subjects.find((x) => x.id === id)?.name
  // Which tasks to list: 'all', 'study' (with a subject) or 'goal:<id>'.
  const [show, setShow] = useState('all')
  // Which day's things to list: 'today' (default), 'week', or another day of this week (YYYY-MM-DD).
  const [when, setWhen] = useState<string>('today')
  const onlyToday = when === 'today'
  const sessions = useLive(() => repo.listFocusSessions(mondayOf(today)), [today], [] as FocusSession[])
  // undefined = nothing picked in the dropdown; null = free focus.
  const [chosen, setChosen] = useState<string | null | undefined>(params.get('task') ?? undefined)
  const [message, setMessage] = useState('')
  // "+ Add pomodoros" window (done without the timer).
  const [adding, setAdding] = useState(false)
  const [editingSession, setEditingSession] = useState<FocusSession | null>(null)
  const [freeSubject, setFreeSubject] = useState<string | null>(null)
  const [freeTarget, setFreeTarget] = useState<StudyTarget>({ topic_id: null, exam_id: null })
  // A block of several subjects: the one you are on (before starting; while running, the timer's).
  const [blockPick, setBlockPick] = useState<number | null>(null)

  // During a round or break the timer decides the task; between rounds the
  // dropdown does (so you can switch task for the next pomodoro).
  const between = state === null || state.phase === 'ready'
  // The dropdown holds a task id, or "ev:<id>" for one of today's calendar events.
  const pickedEvent = between && chosen?.startsWith('ev:') ? chosen.slice(3) : null
  const taskId = !between ? state.taskId : chosen !== undefined && !pickedEvent ? chosen : pickedEvent ? null : (state?.taskId ?? null)
  const task = weekTasks.find((x) => x.id === taskId)
  const goalOf = new Map(tactics.map((x) => [x.id, x.goal_id]))
  const matches = (x: (typeof weekTasks)[number]) =>
    show === 'all' || (show === 'study' ? Boolean(x.subject_id) : x.tactic_id !== null && `goal:${goalOf.get(x.tactic_id)}` === show)
  // Dated that day, or a block of several days that covers it.
  const onDay = (x: (typeof weekTasks)[number], d: string) => !!x.planned_date && (x.planned_date === d || (x.planned_date < d && !!x.end_date && x.end_date >= d))
  const pickedDay = when === 'week' ? null : when === 'today' ? today : when
  const choices = byWhen(weekTasks.filter((x) => (x.status === 'todo' && matches(x) && (pickedDay === null || onDay(x, pickedDay))) || x.id === taskId))
  // The other days of this week, for "Otro día".
  const otherDays = Array.from({ length: 7 }, (_, i) => addDays(mondayOf(today), i)).filter((d) => d !== today)
  // Reminders (🔔) aren't something to focus on.
  const todayEvents = calendarItems(events, [], today, today).filter((i) => i.kind === 'event' && !reminderIdOfEvent(i.event!.id))
  const eventChoice = pickedEvent ? todayEvents.find((i) => i.event!.id === pickedEvent)?.event : undefined

  const running = isRunning(state)
  const paused = isPaused(state)
  const phase = state?.phase ?? 'ready'
  const left = state && phase !== 'ready' ? remainingMs(state, now) : settings.focus * 60_000
  const total = phaseMinutes(phase === 'ready' ? 'focus' : phase, settings) * 60_000
  const progress = total > 0 ? 1 - left / total : 0
  const minutesDone = state ? focusMinutesDone(state, settings, now) : 0

  const start = async () => {
    unlockSound()
    setMessage('')
    await repo.setFocusState({
      ...startFocus(state, taskId, settings, Date.now()),
      label: taskId ? null : (eventChoice?.title ?? null),
      subjectId: taskId ? (currentItem?.subject_id ?? null) : freeSubject,
      topicId: taskId ? (currentItem?.topic_id ?? null) : freeTarget.topic_id,
      examId: taskId ? (currentItem?.exam_id ?? null) : freeTarget.exam_id,
    })
  }
  // The task left when switching during a pomodoro (to offer "mark it done").
  const [switched, setSwitched] = useState<{ taskId: string | null; title: string; minutes: number } | null>(null)
  const switchTo = async (v: string | null) => {
    if (!state) return
    const old = state.taskId
    const oldTitle = (old ? weekTasks.find((x) => x.id === old)?.title : state.label) ?? f.freeFocus
    const event = v?.startsWith('ev:') ? todayEvents.find((i) => i.event!.id === v.slice(3))?.event : undefined
    const nextTask = v && !v.startsWith('ev:') ? v : null
    const minutes = await repo.switchFocusTask(Date.now(), nextTask, {
      label: event?.title ?? null,
      subjectId: event ? subjectOfEvent(event.id) : nextTask ? null : freeSubject,
      topicId: null,
      examId: null,
    })
    setChosen(v)
    const stillOpen = old ? weekTasks.find((x) => x.id === old)?.status === 'todo' : false
    setSwitched(minutes > 0 || stillOpen ? { taskId: stillOpen ? old : null, title: oldTitle, minutes } : null)
  }
  const stop = async (save: boolean) => {
    const saved = await repo.stopFocus(Date.now(), save)
    setMessage(save ? f.saved(saved) : f.discarded)
  }
  const answerDone = async (done: boolean) => {
    if (!state) return
    if (done && state.finished?.taskId) await repo.setTaskStatus(state.finished.taskId, 'done')
    await repo.setFocusState({ ...state, finished: null })
  }

  const todaySessions = sessions.filter((s) => s.date === today)
  const minutesToday = todaySessions.reduce((sum, s) => sum + s.minutes, 0)
  const minutesWeek = sessions.reduce((sum, s) => sum + s.minutes, 0)
  const finishedTask = state?.finished?.taskId ? weekTasks.find((x) => x.id === state.finished!.taskId) : undefined
  // What is being studied: the subject(s) of the task (a block: its own, or
  // those of the tasks inside), of today's exam event, or of the free pomodoro.
  const inside = task ? tasksInBlock(task.id, weekTasks) : []
  const studySubjectIds = task
    ? subjectIdsOf(task, inside)
    : [pickedEvent ? subjectOfEvent(pickedEvent) : (state?.subjectId ?? freeSubject)].filter((x): x is string => !!x)
  // A block of several subjects: you say which one you are on; its minutes go there.
  // Each line of the block (a subject, maybe again with another topic), plus
  // subjects of the tasks inside that have no line of their own.
  const ownItems = task ? subjectItemsOf(task) : []
  const blockItems: SubjectItem[] = task && isBlock(task, tactics)
    ? [...ownItems, ...studySubjectIds.filter((id) => !ownItems.some((x) => x.subject_id === id)).map((id) => ({ subject_id: id, topic_id: null, exam_id: null }))]
    : []
  const choosing = blockItems.length > 1
  const timerOnTask = !!state && !!task && state.taskId === task.id
  const sameLine = (x: { subject_id: string; topic_id?: string | null; exam_id?: string | null }, s: { subjectId?: string | null; topicId?: string | null; examId?: string | null }) =>
    x.subject_id === s.subjectId && (x.topic_id ?? null) === (s.topicId ?? null) && (x.exam_id ?? null) === (s.examId ?? null)
  const timerLine = timerOnTask && state!.subjectId ? blockItems.findIndex((x) => sameLine(x, state!)) : -1
  const currentIndex = !choosing ? null : timerOnTask && state!.phase !== 'ready' && timerLine >= 0 ? timerLine : (blockPick ?? (timerLine >= 0 ? timerLine : null))
  const currentItem = currentIndex !== null ? (blockItems[currentIndex] ?? null) : null
  const currentSubject = currentItem?.subject_id ?? null
  const pickLine = async (i: number) => {
    setBlockPick(i)
    const item = blockItems[i]
    if (!task || !item || !timerOnTask || !state || state.phase === 'ready' || sameLine(item, state)) return
    const target = { subjectId: item.subject_id, topicId: item.topic_id ?? null, examId: item.exam_id ?? null }
    // Mid-pomodoro the minutes so far stay with the line you were on.
    if (state.phase === 'focus') await repo.switchFocusTask(Date.now(), task.id, target)
    else await repo.setFocusState({ ...state, ...target })
  }
  const saveSubjectNote = (note: string) => {
    if (!task || currentIndex === null || !currentItem) return
    const next = currentIndex < ownItems.length ? ownItems.map((x, i) => (i === currentIndex ? { ...x, note } : x)) : [...ownItems, { ...currentItem, note }]
    void repo.updateTask(task.id, subjectItemsPatch(next))
  }
  // The topic(s): of the subject you are on, else of the task (a block: of the tasks inside), or of the free pomodoro.
  const studyTopicIds = currentItem
    ? [currentItem.topic_id ?? null, ...inside.filter((x) => x.subject_id === currentSubject).map((x) => x.topic_id ?? null)].filter((x, i, a): x is string => !!x && a.indexOf(x) === i)
    : task
    ? task.topic_id
      ? [task.topic_id]
      : [...new Set(inside.map((x) => x.topic_id).filter((x): x is string => !!x))]
    : [state?.subjectId ? (state.topicId ?? null) : freeTarget.topic_id].filter((x): x is string => !!x)
  // Weak points are noted for the first one.
  const studyTopicId = studyTopicIds[0] ?? null
  // How a task reads in the list: when, how long and for which subject.
  const optionLabel = (x: Task) => {
    const when = [x.planned_date ? (x.planned_date === today ? t.day.today : date(x.planned_date)) : '', x.start_time ?? ''].filter(Boolean).join(' ')
    const names = subjectIdsOf(x, tasksInBlock(x.id, weekTasks))
      .map(subjectName)
      .filter(Boolean)
      .join(' · ')
    return [`${isBlock(x, tactics) ? '🗓 ' : ''}${x.title}`, when, x.planned_hours ? formatHours(x.planned_hours) : '', names]
      .filter(Boolean)
      .join(' · ')
  }

  return (
    <section className="stack focus-screen">
      <h1>{f.title}</h1>
      <p className="muted">{f.intro}</p>

      <div className="row small-text" role="group" aria-label={f.whenLabel}>
        <button className={onlyToday ? 'chip on' : 'chip'} aria-pressed={onlyToday} disabled={!between} onClick={() => setWhen('today')}>
          {f.onlyToday}
        </button>
        <select
          className={pickedDay && !onlyToday ? 'chip on' : 'chip'}
          aria-label={f.otherDay}
          value={pickedDay && !onlyToday ? pickedDay : ''}
          disabled={!between}
          onChange={(e) => setWhen(e.target.value || 'today')}
        >
          <option value="">{f.otherDay}</option>
          {otherDays.map((d) => (
            <option key={d} value={d}>
              {date(d)}
            </option>
          ))}
        </select>
        <button className={when === 'week' ? 'chip on' : 'chip'} aria-pressed={when === 'week'} disabled={!between} onClick={() => setWhen('week')}>
          {f.wholeWeek}
        </button>
      </div>
      <label className="row small-text">
        <span className="muted">{f.showLabel}</span>
        <select value={show} disabled={!between} onChange={(e) => setShow(e.target.value)}>
          <option value="all">{f.showAll}</option>
          <option value="study">{f.showStudy}</option>
          {goals.map((g) => (
            <option key={g.id} value={`goal:${g.id}`}>
              🎯 {g.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>{f.task}</span>
        <select
          value={pickedEvent ? `ev:${pickedEvent}` : (taskId ?? '')}
          onChange={(e) => {
            const v = e.target.value || null
            // During a pomodoro: change task without stopping the clock.
            if (!between) return void switchTo(v)
            setChosen(v)
            // An exam event of a subject: count the focus for that subject.
            if (v?.startsWith('ev:')) {
              setFreeSubject(subjectOfEvent(v.slice(3)))
              setFreeTarget({ topic_id: null, exam_id: null })
            }
          }}
        >
          <option value="">{f.freeFocus}</option>
          <optgroup label={onlyToday ? f.todayGroup : pickedDay ? f.dayGroup(date(pickedDay)) : f.tasksGroup}>
            {choices.map((x) => (
              <option key={x.id} value={x.id}>
                {optionLabel(x)}
              </option>
            ))}
          </optgroup>
          {todayEvents.length > 0 && (
            <optgroup label={f.calendarGroup}>
              {todayEvents.map((i) => (
                <option key={i.key} value={`ev:${i.event!.id}`}>
                  {i.start !== null ? `${fromMinutes(i.start)} · ` : ''}
                  {i.event!.title}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {!between && <p className="muted small-text" style={{ margin: 0 }}>{f.switchHint}</p>}
      {switched && (
        <div className="note row spread">
          <span>{f.switched(switched.minutes, switched.title)}</span>
          {switched.taskId && (
            <button
              className="btn"
              onClick={async () => {
                await repo.setTaskStatus(switched.taskId!, 'done')
                setSwitched(null)
              }}
            >
              ✓ {f.markItDone}
            </button>
          )}
        </div>
      )}
      {task && (
        <div className="row">
          <label className="field">
            <span>{t.students.subject}</span>
            <SubjectSelect value={task.subject_id ?? null} onChange={(id) => repo.updateTask(task.id, { subject_id: id, topic_id: null, exam_id: null })} />
          </label>
          {task.subject_id && (
            <label className="field">
              <span>{t.students.studyFor}</span>
              <StudyTargetSelect subjectId={task.subject_id} value={{ topic_id: task.topic_id ?? null, exam_id: task.exam_id ?? null }} onChange={(target) => repo.updateTask(task.id, target)} />
            </label>
          )}
          <span className="muted small-text">{f.taskSubjectHint}</span>
        </div>
      )}
      {taskId === null && (
        <label className="field">
          <span>{t.students.subject}</span>
          <SubjectSelect
            value={state?.subjectId ?? freeSubject}
            onChange={(id) => {
              setFreeSubject(id)
              setFreeTarget({ topic_id: null, exam_id: null })
            }}
            disabled={!between}
          />
        </label>
      )}
      {taskId === null && (state?.subjectId ?? freeSubject) && (
        <label className="field">
          <span>{t.students.studyFor}</span>
          <StudyTargetSelect
            subjectId={state?.subjectId ?? freeSubject}
            value={state?.subjectId ? { topic_id: state.topicId ?? null, exam_id: state.examId ?? null } : freeTarget}
            onChange={setFreeTarget}
            disabled={!between}
          />
        </label>
      )}

      {(studySubjectIds.length > 0 || task) && (
        <StudyingNow
          subjectIds={studySubjectIds}
          topicIds={studyTopicIds}
          task={task}
          tasks={weekTasks}
          tactics={tactics}
          subjectName={subjectName}
          pick={choosing ? { lines: blockItems, current: currentIndex, onPick: pickLine, note: currentItem?.note ?? '', onNote: saveSubjectNote } : undefined}
        />
      )}

      {studyTopicId && <WeakPointNote topicId={studyTopicId} />}

      <div className={`focus-clock ${phase}${paused ? ' paused' : ''}`} style={{ ['--p' as string]: progress }}>
        <div className="focus-clock-inner">
          <span className="focus-phase">{f.phase[phase]}</span>
          <span className="focus-time">{formatClock(left)}</span>
          {state && state.round > 0 && <span className="muted small-text">{f.round(state.round + (phase === 'focus' ? 1 : 0))}</span>}
        </div>
      </div>

      {state?.finished && (
        <div className="note stack">
          <strong>{f.finished(state.finished.minutes, finishedTask?.title ?? '')}</strong>
          {finishedTask && finishedTask.status !== 'done' && finishedTask.kind !== 'block' ? (
            <div className="row">
              <span>{f.markDone}</span>
              <button className="btn primary" onClick={() => answerDone(true)}>
                ✓ {f.yesDone}
              </button>
              <button className="btn" onClick={() => answerDone(false)}>
                {f.notYet}
              </button>
            </div>
          ) : (
            <button className="link" onClick={() => answerDone(false)}>
              OK
            </button>
          )}
        </div>
      )}
      {(phase === 'short' || phase === 'long') && <p className="muted">☕ {f.breakTip}</p>}

      {canFloat() && (
        <p className="row small-text floating-open">
          <button className="btn" onClick={() => void openFloatingTimer()}>
            🗔 {f.floatOpen}
          </button>
          <span className="muted">{f.floatHint}</span>
        </p>
      )}
      <div className="row focus-buttons">
        {(state === null || phase === 'ready') && (
          <button className="btn primary big" onClick={start}>
            {state ? f.startNext : f.start}
          </button>
        )}
        {phase === 'focus' && running && (
          <button className="btn big" onClick={() => repo.setFocusState(pause(state!, Date.now()))}>
            ⏸ {f.pause}
          </button>
        )}
        {paused && (
          <button className="btn primary big" onClick={() => repo.setFocusState(resume(state!, Date.now()))}>
            ▶ {f.resume}
          </button>
        )}
        {phase === 'focus' && (
          <>
            <button className="btn" onClick={() => stop(true)} disabled={minutesDone < 1}>
              ■ {f.stopSave(minutesDone)}
            </button>
            <button className="link danger" onClick={() => (minutesDone < 1 || confirm(f.confirmDiscard(minutesDone))) && stop(false)}>
              {f.discard}
            </button>
          </>
        )}
        {(phase === 'short' || phase === 'long') && (
          <>
            <button className="btn" onClick={() => repo.setFocusState({ ...state!, phase: 'ready', endsAt: null, remainingMs: null })}>
              ⏭ {f.skipBreak}
            </button>
            <button className="link" onClick={() => stop(false)}>
              {f.endBreak}
            </button>
          </>
        )}
        {phase === 'ready' && state && (
          <button className="link" onClick={() => repo.setFocusState(null)}>
            {f.endBreak}
          </button>
        )}
      </div>
      {message && <p className="flash">{message}</p>}
      {task && <p className="muted small-text">{task.title}: {formatHours(task.actual_hours ?? 0)}{task.planned_hours ? ` / ${formatHours(task.planned_hours)}` : ''}</p>}

      <div className="card">
        <div className="row spread">
          <h2>{f.today}</h2>
          <button className="btn small" onClick={() => setAdding(true)}>
            + {f.addManual}
          </button>
        </div>
        <p className="muted small-text">{f.totals(formatHours(minutesToday / 60), formatHours(minutesWeek / 60))}</p>
        {todaySessions.length === 0 ? (
          <p className="muted">{f.noSessions}</p>
        ) : (
          <ul className="session-list">
            {todaySessions.map((s) => (
              <li key={s.id}>
                <span className="muted">{new Date(s.started_at).toTimeString().slice(0, 5)}</span> {s.task_title || f.free} ·{' '}
                {s.minutes} min{!s.completed && <span className="muted"> ({f.early})</span>}{s.manual && <span className="muted"> ({f.manualTag})</span>}{' '}
                <button className="link small-text" onClick={() => setEditingSession(s)}>
                  {f.editSession}
                </button>{' '}
                <button
                  className="link danger small-text"
                  aria-label={f.deleteSession(s.task_title || f.free)}
                  title={f.deleteSession(s.task_title || f.free)}
                  onClick={() => confirm(f.confirmDeleteSession(s.minutes)) && repo.deleteFocusSession(s.id)}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <FocusSettingsForm settings={settings} />
      {adding && (
        <AddPomodoros
          tasks={byPriority(weekTasks)}
          settings={settings}
          initialTask={taskId ?? null}
          onDone={(text) => {
            setAdding(false)
            if (text) setMessage(text)
          }}
        />
      )}
      {editingSession && (
        <AddPomodoros
          key={editingSession.id}
          tasks={byPriority(weekTasks)}
          settings={settings}
          initialTask={null}
          editing={editingSession}
          onDone={(text) => {
            setEditingSession(null)
            if (text) setMessage(text)
          }}
        />
      )}
    </section>
  )
}

/** Pomodoro lengths (also in Options). */
export function FocusSettingsForm({ settings, open }: { settings: FocusSettings; open?: boolean }) {
  const { t } = useI18n()
  const f = t.focus
  const set = (patch: Partial<FocusSettings>) => {
    const next = { ...settings, ...patch }
    // Whole minutes, at least 1 (focus 1–120, breaks 1–60, long every 1–10).
    const clamp = (v: number, max: number) => Math.min(max, Math.max(1, Math.round(v)))
    void repo.setSetting('focusSettings', {
      focus: clamp(next.focus, 120),
      shortBreak: clamp(next.shortBreak, 60),
      longBreak: clamp(next.longBreak, 60),
      longEvery: clamp(next.longEvery, 10),
      autoStart: next.autoStart !== false,
    })
  }
  const field = (label: string, key: 'focus' | 'shortBreak' | 'longBreak' | 'longEvery') => (
    <label className="field">
      <span>{label}</span>
      <NumberField className="num small" min={1} step={1} value={settings[key]} onChange={(v) => v !== null && set({ [key]: v })} />
    </label>
  )
  return (
    <details className="card" open={open}>
      <summary>{f.settings}</summary>
      <div className="row" style={{ marginTop: '0.6rem' }}>
        {field(f.focusLen, 'focus')}
        {field(f.shortLen, 'shortBreak')}
        {field(f.longLen, 'longBreak')}
        {field(f.longEvery, 'longEvery')}
      </div>
      <label className="row small-text" style={{ marginTop: '0.5rem' }}>
        <input type="checkbox" checked={settings.autoStart !== false} onChange={(e) => set({ autoStart: e.target.checked })} />
        {f.autoStart}
      </label>
    </details>
  )
}

/**
 * What you are working on, one tap away: a link to each subject's page, the
 * task (or block) itself, and the notes of the topic you are studying,
 * written here and saved in the topic.
 */
function StudyingNow({
  subjectIds,
  topicIds,
  task,
  tasks,
  tactics,
  subjectName,
  pick,
}: {
  subjectIds: string[]
  topicIds: string[]
  task: Task | undefined
  tasks: Task[]
  tactics: Tactic[]
  subjectName: (id: string) => string | undefined
  /** A block of several subjects: which one you are on, and its note in the block. */
  pick?: { lines: SubjectItem[]; current: number | null; onPick: (i: number) => void; note: string; onNote: (note: string) => void }
}) {
  const { t } = useI18n()
  const f = t.focus
  const [open, setOpen] = useState(false)
  const topics = useLive(() => repo.listTopics(), [], [] as Topic[])
  const exams = useLive(() => repo.listExams(), [], [] as Exam[])
  const [big, setBig] = useState<Topic | null>(null)
  const mine = topicIds.map((id) => topics.find((x) => x.id === id)).filter((x): x is Topic => !!x)
  return (
    <div className="card-inset stack-tight focus-now">
      <div className="row">
        <span className="muted small-text">{f.workingOn}</span>
        {subjectIds.map((id) =>
          subjectName(id) ? (
            <Link key={id} className="btn small" to={`/students/${id}`}>
              {subjectName(id)} →
            </Link>
          ) : null,
        )}
        {task && (
          <button className="btn small" onClick={() => setOpen(true)}>
            {isBlock(task, tactics) ? f.openBlock : f.openTask}
          </button>
        )}
      </div>
      {pick && (
        <div className="stack-tight">
          <div className="row" role="group" aria-label={f.nowWith}>
            <span className="small-text">{f.nowWith}</span>
            {pick.lines.map((x, i) => {
              const topic = x.topic_id ? topics.find((tp) => tp.id === x.topic_id)?.name : undefined
              const exam = x.exam_id ? exams.find((e) => e.id === x.exam_id)?.title : undefined
              return (
                <button key={i} type="button" className={`chip${pick.current === i ? ' on' : ''}`} aria-pressed={pick.current === i} onClick={() => pick.onPick(i)}>
                  {[
                    subjectName(x.subject_id),
                    topic ?? exam ??
                      // Same subject twice without a topic: its note tells the lines apart.
                      (pick.lines.filter((y) => y.subject_id === x.subject_id).length > 1 && x.note?.trim()
                        ? x.note.trim().length > 30 ? x.note.trim().slice(0, 29) + '…' : x.note.trim()
                        : undefined),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </button>
              )
            })}
          </div>
          <span className="muted small-text">{pick.current !== null ? f.nowWithHint : f.pickSubjectHint}</span>
          {pick.current !== null && pick.lines[pick.current] && (
            <TextField
              value={pick.note}
              placeholder={t.students.subjectNote}
              ariaLabel={f.blockSubjectNote(subjectName(pick.lines[pick.current].subject_id) ?? '')}
              onSave={pick.onNote}
            />
          )}
        </div>
      )}
      {mine.map((tp) => (
        <div key={tp.id} className="phase-note-wrap">
          <span className="small-text">{f.topicNotes(tp.name)}</span>
          <TextField multiline rows={3} className="textarea phase-note" ariaLabel={f.topicNotes(tp.name)} placeholder={f.topicNotesPlaceholder} value={tp.notes ?? ''} onSave={(notes) => repo.updateTopic(tp.id, { notes })} />
          <button className="link small-text phase-note-expand" onClick={() => setBig(tp)}>
            ⤢ {t.students.phases.expand}
          </button>
        </div>
      ))}
      {big && <BigNote title={f.topicNotes(big.name)} value={big.notes ?? ''} onSave={(notes) => repo.updateTopic(big.id, { notes })} onClose={() => setBig(null)} />}
      {open && task && <TaskWindow task={task} tasks={tasks} tactics={tactics} onClose={() => setOpen(false)} />}
    </div>
  )
}

/** "Any weak point in this topic?": one line, Enter notes it in the topic. */
function WeakPointNote({ topicId }: { topicId: string }) {
  const { t } = useI18n()
  const w = t.students.weak
  const [added, setAdded] = useState(false)
  return (
    <div className="card-inset stack-tight">
      <span className="small-text">
        🔎 {w.focusTitle} {added && <span className="good">{w.added}</span>}
      </span>
      <WeakPointInput topicId={topicId} onAdded={() => setAdded(true)} />
    </div>
  )
}

/**
 * Pomodoros done without the timer (you forgot to start it, studied away
 * from the computer…), added by hand: which task (or free focus with a
 * subject), the day, when the first one started, how many and how long.
 * They count like any finished pomodoro. For a block: which part of it (one of
 * its subject lines, or one of its tasks inside). With `editing`, the same
 * window changes a pomodoro already saved.
 */
function AddPomodoros({
  tasks,
  settings,
  initialTask,
  editing,
  onDone,
}: {
  tasks: Task[]
  settings: FocusSettings
  initialTask: string | null
  editing?: FocusSession
  onDone: (message: string) => void
}) {
  const { t } = useI18n()
  const f = t.focus
  const subjects = useLive(repo.listSubjects, [], [] as Subject[])
  const topics = useLive(() => repo.listTopics(), [], [] as Topic[])
  const exams = useLive(() => repo.listExams(), [], [] as Exam[])
  // The block a task inside belongs to: picking it means "that block, this part".
  const blockOf = (id: string | null) => {
    const x = id ? tasks.find((y) => y.id === id) : undefined
    return x?.block_id && tasks.some((y) => y.id === x.block_id) ? x.block_id : (id ?? null)
  }
  const first = editing ? editing.task_id : initialTask
  const [taskId, setTaskId] = useState<string | null>(first && tasks.some((x) => x.id === first) ? blockOf(first) : null)
  const task = tasks.find((x) => x.id === taskId)
  const lines = task ? subjectItemsOf(task) : []
  const inside = task ? tasks.filter((y) => y.block_id === task.id) : []
  // Which part of a block: '' = the whole block, 'line:<i>' = one of its subject lines, 'task:<id>' = a task inside.
  const [part, setPart] = useState(() => {
    if (!editing?.task_id) return ''
    const own = tasks.find((x) => x.id === editing.task_id)
    if (own?.block_id && own.block_id === blockOf(editing.task_id)) return `task:${own.id}`
    if (editing.own_subject && own) {
      const i = subjectItemsOf(own).findIndex((l) => l.subject_id === editing.subject_id && (l.topic_id ?? null) === (editing.topic_id ?? null) && (l.exam_id ?? null) === (editing.exam_id ?? null))
      const j = i >= 0 ? i : subjectItemsOf(own).findIndex((l) => l.subject_id === editing.subject_id)
      if (j >= 0) return `line:${j}`
    }
    return ''
  })
  const [subject, setSubject] = useState<string | null>(editing && !editing.task_id ? (editing.subject_id ?? null) : null)
  const [target, setTarget] = useState<StudyTarget>(
    editing && !editing.task_id ? { topic_id: editing.topic_id ?? null, exam_id: editing.exam_id ?? null } : { topic_id: null, exam_id: null },
  )
  const startOf = editing ? new Date(editing.started_at) : null
  const [date, setDate] = useState(startOf ? todayISO(startOf) : todayISO())
  const [count, setCount] = useState<number | null>(1)
  const [minutes, setMinutes] = useState<number | null>(editing ? editing.minutes : settings.focus)
  // By default it ended just now: the first one started (count × length) ago, on a 5-minute mark.
  const [time, setTime] = useState(() => {
    if (startOf) return fromMinutes(startOf.getHours() * 60 + startOf.getMinutes())
    const d = new Date(Date.now() - settings.focus * 60_000)
    return fromMinutes(Math.floor((d.getHours() * 60 + d.getMinutes()) / 5) * 5)
  })
  const n = editing ? 1 : Math.max(1, Math.min(20, Math.round(count ?? 1)))
  const length = Math.max(1, Math.round(minutes ?? settings.focus))

  const subjectName = (id: string) => subjects.find((x) => x.id === id)?.name ?? ''
  const lineLabel = (l: SubjectItem) =>
    [subjectName(l.subject_id), (l.topic_id && topics.find((x) => x.id === l.topic_id)?.name) || (l.exam_id && exams.find((x) => x.id === l.exam_id)?.title) || l.note?.trim()]
      .filter(Boolean)
      .join(' · ')

  // What the minutes go to.
  const chosen = (): { id: string | null; study: { subjectId: string | null; topicId: string | null; examId: string | null } } => {
    if (!taskId) return { id: null, study: { subjectId: subject, topicId: target.topic_id, examId: target.exam_id } }
    if (part.startsWith('task:')) return { id: part.slice(5), study: { subjectId: null, topicId: null, examId: null } }
    const line = part.startsWith('line:') ? lines[Number(part.slice(5))] : undefined
    if (line && lines.length > 1) return { id: taskId, study: { subjectId: line.subject_id, topicId: line.topic_id ?? null, examId: line.exam_id ?? null } }
    return { id: taskId, study: { subjectId: null, topicId: null, examId: null } }
  }
  const whatLabel = () => {
    if (!task) return subject ? subjectName(subject) || f.freeFocus : f.freeFocus
    if (part.startsWith('task:')) return tasks.find((x) => x.id === part.slice(5))?.title ?? task.title
    const line = part.startsWith('line:') ? lines[Number(part.slice(5))] : undefined
    return line ? `${task.title} · ${lineLabel(line)}` : task.title
  }

  const save = async () => {
    const { id, study } = chosen()
    if (editing) {
      await repo.updateFocusSession(editing.id, id, new Date(`${date}T${time}:00`).toISOString(), length, { ...study, label: null })
      onDone(f.manualEdited(whatLabel()))
      return
    }
    await repo.addManualFocus(id, manualStarts(date, time, n, length, settings.shortBreak), length, { ...study, label: null })
    onDone(f.manualAdded(n, formatHours((n * length) / 60), whatLabel()))
  }

  return (
    <Modal title={editing ? f.editManualTitle : f.addManualTitle} onClose={() => onDone('')}>
      {!editing && <p className="muted small-text">{f.addManualHint}</p>}
      <label className="field">
        <span>{f.task}</span>
        <select
          value={taskId ?? ''}
          onChange={(e) => {
            setTaskId(e.target.value || null)
            setPart('')
          }}
        >
          <option value="">{f.freeFocus}</option>
          {tasks
            .filter((x) => !(x.block_id && tasks.some((y) => y.id === x.block_id)))
            .map((x) => (
              <option key={x.id} value={x.id}>
                {x.status === 'done' ? '✓ ' : ''}
                {x.title}
              </option>
            ))}
        </select>
      </label>
      {task && (lines.length > 1 || inside.length > 0) && (
        <label className="field">
          <span>{f.manualPart}</span>
          <select value={part} onChange={(e) => setPart(e.target.value)}>
            <option value="">{f.manualWholeBlock}</option>
            {lines.length > 1 && (
              <optgroup label={f.manualLines}>
                {lines.map((l, i) => (
                  <option key={i} value={`line:${i}`}>
                    {lineLabel(l)}
                  </option>
                ))}
              </optgroup>
            )}
            {inside.length > 0 && (
              <optgroup label={f.manualInside}>
                {inside.map((x) => (
                  <option key={x.id} value={`task:${x.id}`}>
                    {x.status === 'done' ? '✓ ' : ''}
                    {x.title}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
      )}
      {!taskId && (
        <>
          <label className="field">
            <span>{t.students.subject}</span>
            <SubjectSelect
              value={subject}
              onChange={(id) => {
                setSubject(id)
                setTarget({ topic_id: null, exam_id: null })
              }}
            />
          </label>
          {subject && (
            <label className="field">
              <span>{t.students.studyFor}</span>
              <StudyTargetSelect subjectId={subject} value={target} onChange={setTarget} />
            </label>
          )}
        </>
      )}
      <div className="row">
        <label className="field">
          <span>{f.manualDay}</span>
          <DateInput value={date} max={todayISO()} onChange={(v) => v && setDate(v)} />
        </label>
        <label className="field">
          <span>{editing ? f.manualStartOne : f.manualStart}</span>
          <TimeInput step={300} value={time} onChange={setTime} />
        </label>
      </div>
      <div className="row">
        {!editing && (
          <label className="field">
            <span>{f.manualCount}</span>
            <NumberField className="num small" min={1} max={20} step={1} value={count} onChange={setCount} />
          </label>
        )}
        <label className="field">
          <span>{editing ? f.manualMinutesOne : f.manualMinutes}</span>
          <NumberField className="num small" min={1} step={1} value={minutes} onChange={setMinutes} />
        </label>
      </div>
      <p className="muted small-text">{editing ? f.manualEditSummary(whatLabel(), formatHours(length / 60)) : f.manualTotal(formatHours((n * length) / 60))}</p>
      <div className="row">
        <button className="btn primary" onClick={save}>
          {editing ? t.common.save : f.manualSave(n)}
        </button>
        <button className="btn" onClick={() => onDone('')}>
          {t.common.cancel}
        </button>
      </div>
    </Modal>
  )
}
