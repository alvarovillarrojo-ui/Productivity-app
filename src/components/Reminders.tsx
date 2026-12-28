// Reminders (logic/reminders.ts):
//   - RemindersCard: the reminders of a day (late ones, today's, coming ones
//     inside their "days before"), tick them done, tap one to change it, and
//     a form to add new ones. On Home and in Day → Opening; in Day → Closing
//     it also shows tomorrow's.
//   - ReminderDialog: change the text, day, time or "days before"; tick or
//     delete. Also opened from the calendar (a reminder is an event "🔔 …").
import { useRef, useState } from 'react'
import * as repo from '../data/repo'
import { useLive } from '../data/useLive'
import type { Reminder } from '../data/types'
import { useI18n } from '../i18n'
import { DAYS_BEFORE_CHOICES, pendingCount, reminderIdOfEvent, remindersForDay, type DayReminder } from '../logic/reminders'
import { addDays } from '../logic/weeks'
import { DateInput, TimeInput } from './DateTimeInput'
import Modal from './Modal'

export const useReminders = () => useLive(repo.listReminders, [], [] as Reminder[])

/**
 * For calendars: `open(eventId)` opens the reminder behind a "🔔" event and
 * returns true (false = not a reminder); render `dialog` somewhere.
 */
export function useReminderOpener() {
  const all = useReminders()
  const [id, setId] = useState<string | null>(null)
  const reminder = id ? (all.find((x) => x.id === id) ?? null) : null
  return {
    open: (eventId: string) => {
      const rid = reminderIdOfEvent(eventId)
      if (rid) setId(rid)
      return rid !== null
    },
    dialog: reminder ? <ReminderDialog reminder={reminder} onClose={() => setId(null)} /> : null,
  }
}

export function RemindersCard({ day, canAdd = true, alsoTomorrow = false }: { day: string; canAdd?: boolean; alsoTomorrow?: boolean }) {
  const { t } = useI18n()
  const m = t.reminders
  const all = useReminders()
  const list = remindersForDay(all, day)
  const tomorrow = addDays(day, 1)
  // Tomorrow's own reminders (not already in today's list as "coming").
  const shownIds = new Set(list.map((x) => x.reminder.id))
  const forTomorrow = alsoTomorrow ? remindersForDay(all, tomorrow).filter((x) => x.when === 'today' && !shownIds.has(x.reminder.id)) : []
  const pending = pendingCount(list)
  const [open, setOpen] = useState<string | null>(null)
  const opened = open ? (all.find((x) => x.id === open) ?? null) : null

  return (
    <div className="card reminders">
      <h2>
        🔔 {m.title} {pending > 0 && <span className="reminder-badge">{pending}</span>}
      </h2>
      {list.length === 0 ? <p className="muted small-text">{m.none}</p> : <ReminderList items={list} onOpen={setOpen} />}
      {alsoTomorrow && (
        <>
          <h3 className="small-text">{m.tomorrow}</h3>
          {forTomorrow.length === 0 ? <p className="muted small-text">{m.noneTomorrow}</p> : <ReminderList items={forTomorrow} onOpen={setOpen} tomorrow />}
        </>
      )}
      {canAdd && <AddReminder defaultDate={alsoTomorrow ? tomorrow : day} />}
      {opened && <ReminderDialog reminder={opened} onClose={() => setOpen(null)} />}
    </div>
  )
}

function ReminderList({ items, onOpen, tomorrow }: { items: DayReminder[]; onOpen: (id: string) => void; tomorrow?: boolean }) {
  const { t, date } = useI18n()
  const m = t.reminders
  const whenText = (x: DayReminder) =>
    tomorrow ? m.tomorrowShort : x.when === 'late' ? m.late(date(x.reminder.date)) : x.when === 'soon' ? m.inDays(x.daysLeft, date(x.reminder.date)) : m.today
  return (
    <ul className="reminder-list">
      {items.map((x) => {
        const done = !!x.reminder.done_at
        return (
          <li key={x.reminder.id} className={done ? 'done' : x.when === 'late' ? 'late' : ''}>
            <button
              className="reminder-check"
              aria-label={done ? m.markNotDone(x.reminder.text) : m.markDone(x.reminder.text)}
              aria-pressed={done}
              onClick={() => repo.setReminderDone(x.reminder.id, !done)}
            >
              {done ? '☑' : '☐'}
            </button>
            <button className="link reminder-text" onClick={() => onOpen(x.reminder.id)}>
              {x.reminder.text}
            </button>
            <span className={x.when === 'late' ? 'bad small-text' : 'muted small-text'}>
              {x.reminder.time ? `${x.reminder.time} · ` : ''}
              {whenText(x)}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

const daysBeforeLabel = (m: { daysBefore: (n: number) => string }, n: number) => m.daysBefore(n)

function AddReminder({ defaultDate }: { defaultDate: string }) {
  const { t } = useI18n()
  const m = t.reminders
  const [text, setText] = useState('')
  const [date, setDate] = useState(defaultDate)
  const [time, setTime] = useState('')
  const [before, setBefore] = useState(0)
  const ref = useRef<HTMLInputElement>(null)

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim() || !date) return
    const data = { text, date, time: time || null, days_before: before }
    // Clear first, so the next one can be typed right away.
    setText('')
    setTime('')
    setBefore(0)
    ref.current?.focus()
    await repo.createReminder(data)
  }

  return (
    <form className="reminder-add" onSubmit={add}>
      <input ref={ref} className="grow" placeholder={m.placeholder} aria-label={m.placeholder} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="row reminder-add-when">
        <DateInput aria-label={m.date} title={m.date} value={date} onChange={(v) => v && setDate(v)} />
        <TimeInput aria-label={m.time} title={m.time} value={time} onChange={setTime} />
        <select aria-label={m.notify} title={m.notify} value={before} onChange={(e) => setBefore(Number(e.target.value))}>
          {DAYS_BEFORE_CHOICES.map((n) => (
            <option key={n} value={n}>
              {daysBeforeLabel(m, n)}
            </option>
          ))}
        </select>
        <button className="btn primary" disabled={!text.trim()}>
          {m.add}
        </button>
      </div>
    </form>
  )
}

export function ReminderDialog({ reminder, onClose }: { reminder: Reminder; onClose: () => void }) {
  const { t } = useI18n()
  const m = t.reminders
  const [text, setText] = useState(reminder.text)
  const [date, setDate] = useState(reminder.date)
  const [time, setTime] = useState(reminder.time ?? '')
  const [before, setBefore] = useState(reminder.days_before)
  const done = !!reminder.done_at

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!text.trim() || !date) return
    await repo.updateReminder(reminder.id, { text: text.trim(), date, time: time || null, days_before: before })
    onClose()
  }
  const remove = async () => {
    if (!confirm(m.confirmDelete(reminder.text))) return
    await repo.deleteReminder(reminder.id)
    onClose()
  }

  return (
    <Modal title={`🔔 ${m.editTitle}`} onClose={onClose}>
      <form className="stack" onSubmit={save}>
        <label className="field">
          <span>{m.text}</span>
          <input value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="row">
          <label className="field">
            <span>{m.date}</span>
            <DateInput value={date} onChange={(v) => v && setDate(v)} />
          </label>
          <label className="field">
            <span>{m.time}</span>
            <TimeInput value={time} onChange={setTime} />
          </label>
          <label className="field">
            <span>{m.notify}</span>
            <select value={before} onChange={(e) => setBefore(Number(e.target.value))}>
              {DAYS_BEFORE_CHOICES.map((n) => (
                <option key={n} value={n}>
                  {daysBeforeLabel(m, n)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="row">
          <button className="btn primary" type="submit" disabled={!text.trim()}>
            {t.common.save}
          </button>
          <button className="btn" type="button" onClick={() => repo.setReminderDone(reminder.id, !done).then(onClose)}>
            {done ? m.undo : `☑ ${m.done}`}
          </button>
          <button className="link danger" type="button" data-shortcut="delete" style={{ marginLeft: 'auto' }} onClick={remove}>
            {t.common.delete}
          </button>
        </div>
      </form>
    </Modal>
  )
}
