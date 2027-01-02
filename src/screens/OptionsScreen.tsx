// Options: settings in one place.
//   - colour areas of the calendar (rename / recolour: every event of the
//     area changes at once) and the colours of the cycle's goals
//   - classes and repeated events: every event with the same title can get a
//     new time, area, type or name, or be deleted, all at once
//   - pomodoro: sound (tone, volume, repeats, try it) and lengths
//   - calendar hours, the waking hours used for free time, language
import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import * as repo from '../data/repo'
import { useActiveCycle, useGoals } from '../data/hooks'
import { useLive } from '../data/useLive'
import type { CalendarEvent, EventCategory, FocusSound } from '../data/types'
import { LANGUAGES, useI18n, type Lang } from '../i18n'
import AreasEditor from '../components/AreasEditor'
import { DEADLINE_GROUPS, DEFAULT_DEADLINE_COLORS } from '../logic/study'
import ColorPicker from '../components/ColorPicker'
import NumberField from '../components/NumberField'
import { TimeInput } from '../components/DateTimeInput'
import { goalColor } from '../components/colors'
import { DEFAULT_FOCUS_SOUND, playSound, SOUND_TONES, unlockSound } from '../components/sound'
import { FocusSettingsForm } from './FocusScreen'
import { DEFAULT_FOCUS_SETTINGS } from '../logic/focus'
import { DEFAULT_CALENDAR_HOURS, groupEventsByTitle, isValidTime, type EventGroup } from '../logic/calendar'
import { isPickableArea, resolveEventColor } from '../logic/areas'
import { parseSiteList } from '../logic/focusBlock'
import { useExtensionConnected, useFocusBlock } from '../components/FocusBlockBridge'

export default function OptionsScreen() {
  const { t } = useI18n()
  const o = t.options
  const cycle = useActiveCycle()
  const goals = useGoals(cycle?.id)
  const categories = useLive(repo.listCategories, [], [] as EventCategory[])

  return (
    <section className="stack options">
      <h1>{o.title}</h1>
      <p className="muted">{o.intro}</p>

      <details className="card" open>
        <summary>
          <h2>🎨 {o.areasTitle}</h2>
        </summary>
        <AreasEditor categories={categories} goals={goals} />
        <DeadlineColors />
        {goals.length > 0 && (
          <div className="stack-tight">
            <h3>{o.goalColors}</h3>
            {goals.map((g, i) => (
              <div key={g.id} className="row">
                <span className="grow">{g.name}</span>
                <ColorPicker value={g.color ?? null} auto={goalColor(i)} label={t.goalsScreen.color} autoLabel={t.goalsScreen.autoColor} onChange={(color) => repo.updateGoal(g.id, { color })} />
              </div>
            ))}
          </div>
        )}
      </details>

      <details className="card">
        <summary>
          <h2>📚 {o.classesTitle}</h2>
        </summary>
        <ClassesEditor categories={categories} />
      </details>

      <details className="card">
        <summary>
          <h2>🔔 {o.pomodoroTitle}</h2>
        </summary>
        <SoundSettings />
        <PomodoroLengths />
      </details>

      <details className="card">
        <summary>
          <h2>{o.blockTitle}</h2>
        </summary>
        <FocusBlockSettingsCard />
      </details>

      <details className="card">
        <summary>
          <h2>⚙️ {o.otherTitle}</h2>
        </summary>
        <OtherSettings />
      </details>

      <p className="muted small-text">
        {o.dataHint} <Link to="/data">{t.nav.data} →</Link>
      </p>
    </section>
  )
}

// ---------- classes and repeated events ----------

function ClassesEditor({ categories }: { categories: EventCategory[] }) {
  const { t } = useI18n()
  const o = t.options
  const events = useLive(repo.listEvents, [], [] as CalendarEvent[])
  const [search, setSearch] = useState('')
  const groups = groupEventsByTitle(events).filter((g) => g.title.toLowerCase().includes(search.trim().toLowerCase()))
  return (
    <div className="stack">
      <p className="muted small-text">{o.classesHint}</p>
      <input placeholder={o.searchClasses} aria-label={o.searchClasses} value={search} onChange={(e) => setSearch(e.target.value)} />
      {groups.length === 0 ? (
        <p className="muted">{o.noClasses}</p>
      ) : (
        <ul className="class-groups">
          {groups.map((g) => (
            <ClassGroup key={g.title.toLowerCase()} group={g} categories={categories} />
          ))}
        </ul>
      )}
    </div>
  )
}

function ClassGroup({ group, categories }: { group: EventGroup; categories: EventCategory[] }) {
  const { t, date } = useI18n()
  const o = t.options
  const c = t.calendar
  const ids = group.events.map((e) => e.id)
  const first = group.events[0]
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(group.title)
  const [start, setStart] = useState(first.start_time ?? '')
  const [end, setEnd] = useState(first.end_time ?? '')
  const [message, setMessage] = useState('')
  const areaIds = new Set(group.events.map((e) => e.category_id ?? null))
  const area = areaIds.size === 1 ? [...areaIds][0] : undefined
  const kinds = new Set(group.events.map((e) => e.kind ?? 'other'))
  const kind = kinds.size === 1 ? [...kinds][0] : undefined
  const color = resolveEventColor(first, categories) ?? '#94a3b8'
  const flash = (text: string) => {
    setMessage(text)
    setTimeout(() => setMessage(''), 3000)
  }

  const applyTime = async () => {
    if (!isValidTime(start) || !isValidTime(end) || end <= start) return flash(c.endBeforeStart)
    await repo.updateEvents(ids, { start_time: start, end_time: end })
    flash(o.changedAll(ids.length))
  }
  const rename = async () => {
    if (!name.trim() || name.trim() === group.title) return
    await repo.updateEvents(ids, { title: name.trim() })
    flash(o.changedAll(ids.length))
  }
  const removeAll = async () => {
    if (confirm(o.confirmDeleteAll(ids.length, group.title))) await repo.deleteEvents(ids)
  }

  return (
    <li className="class-group">
      <button type="button" className="class-group-head" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="dot-color" style={{ background: color }} />
        <strong className="grow">{group.title}</strong>
        <span className="muted small-text">
          {o.eventCount(ids.length)} · {group.times.map((x) => x ?? c.allDay).join(', ')}
        </span>
        <span aria-hidden>{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="stack class-group-body">
          <p className="muted small-text">
            {o.dates(date(first.date), date(group.events[group.events.length - 1].date))}
            {first.repeat_weekly ? ` · ↻ ${c.repeatEvery[first.repeat_every ?? 'week']}` : ''}
          </p>
          <div className="row">
            <label className="field grow">
              <span>{c.titleField}</span>
              <input value={name} onChange={(e) => setName(e.target.value)} onBlur={rename} onKeyDown={(e) => e.key === 'Enter' && rename()} />
            </label>
          </div>
          <div className="row">
            <label className="field">
              <span>{c.start}</span>
              <TimeInput value={start} onChange={setStart} />
            </label>
            <label className="field">
              <span>{c.end}</span>
              <TimeInput value={end} onChange={setEnd} />
            </label>
            <button type="button" className="btn" onClick={applyTime}>
              {o.applyToAll(ids.length)}
            </button>
          </div>
          {group.times.length > 1 && <p className="warn small-text">{o.differentTimes}</p>}
          <div className="field">
            <span>{c.kindLabel}</span>
            <div className="seg">
              {(['class', 'deadline', 'other'] as const).map((k) => (
                <button key={k} type="button" className={kind === k ? 'on' : undefined} aria-pressed={kind === k} onClick={() => repo.updateEvents(ids, { kind: k })}>
                  {c.kinds[k]}
                </button>
              ))}
            </div>
          </div>
          <div className="field">
            <span>{c.category}</span>
            <div className="row">
              {[null, ...categories.filter(isPickableArea)].map((cat) => {
                const on = area === (cat?.id ?? null)
                return (
                  <button
                    key={cat?.id ?? 'none'}
                    type="button"
                    className={on ? 'chip on' : 'chip'}
                    aria-pressed={on}
                    onClick={() => repo.updateEvents(ids, { category_id: cat?.id ?? null })}
                  >
                    {cat && <span className="dot-color" style={{ background: cat.color }} />}
                    {cat ? cat.name : c.noCategory}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="row spread">
            {message ? <span className="flash">{message}</span> : <span />}
            <button type="button" className="link danger" onClick={removeAll}>
              {o.deleteAll(ids.length)}
            </button>
          </div>
        </div>
      )}
    </li>
  )
}

// ---------- pomodoro ----------

function SoundSettings() {
  const { t } = useI18n()
  const o = t.options
  const sound = useLive(async () => (await repo.getSetting('focusSound')) ?? DEFAULT_FOCUS_SOUND, [], DEFAULT_FOCUS_SOUND)
  const save = (patch: Partial<FocusSound>) => repo.setSetting('focusSound', { ...sound, ...patch })
  const tryIt = (s: FocusSound = sound) => {
    unlockSound()
    playSound(s)
  }
  return (
    <div className="stack">
      <h3>{o.soundTitle}</h3>
      <div className="row" role="radiogroup" aria-label={o.soundTitle}>
        {SOUND_TONES.map((tone) => (
          <button
            key={tone}
            type="button"
            role="radio"
            aria-checked={sound.tone === tone}
            className={sound.tone === tone ? 'chip on' : 'chip'}
            onClick={() => {
              void save({ tone })
              tryIt({ ...sound, tone })
            }}
          >
            {o.tones[tone]}
          </button>
        ))}
      </div>
      <div className="row">
        <label className="field grow">
          <span>
            {o.volume}: {sound.volume}%
          </span>
          <input type="range" min={0} max={100} step={5} value={sound.volume} disabled={sound.tone === 'off'} onChange={(e) => save({ volume: Number(e.target.value) })} />
        </label>
        <label className="field">
          <span>{o.repeat}</span>
          <select value={sound.repeat} disabled={sound.tone === 'off'} onChange={(e) => save({ repeat: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {o.times(n)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn" disabled={sound.tone === 'off'} onClick={() => tryIt()}>
          🔊 {o.tryIt}
        </button>
      </div>
      <p className="muted small-text">{o.soundHint}</p>
    </div>
  )
}

function PomodoroLengths() {
  const settings = useLive(repo.getFocusSettings, [], DEFAULT_FOCUS_SETTINGS)
  return <FocusSettingsForm settings={settings} open />
}

// ---------- blocking sites during focus ----------

function FocusBlockSettingsCard() {
  const { t } = useI18n()
  const o = t.options
  const settings = useFocusBlock()
  const connected = useExtensionConnected()
  const save = (patch: Partial<typeof settings>) => void repo.setSetting('focusBlock', { ...settings, ...patch })
  return (
    <div className="stack">
      <p className="muted small-text">{o.blockIntro}</p>
      {connected ? (
        <p className="small-text ext-status ok">{o.extOk}</p>
      ) : (
        <div className="small-text ext-status">
          <p>{o.extMissing}</p>
          <ol>
            {o.extSteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </div>
      )}
      <SiteList label={o.blockList} sites={settings.block} onSave={(block) => save({ block, wait: settings.wait.filter((s) => !block.includes(s)) })} />
      <SiteList label={o.waitList} sites={settings.wait} onSave={(wait) => save({ wait: wait.filter((s) => !settings.block.includes(s)) })} />
      <div className="row">
        <span className="grow">{o.waitSeconds}</span>
        <NumberField className="num small" min={3} max={300} step={1} ariaLabel={o.waitSeconds} value={settings.waitSeconds} onChange={(v) => v !== null && v >= 3 && v <= 300 && save({ waitSeconds: Math.round(v) })} />
      </div>
      <p className="muted small-text">{o.waitHint}</p>
    </div>
  )
}

function SiteList({ label, sites, onSave }: { label: string; sites: string[]; onSave: (sites: string[]) => void }) {
  const { t } = useI18n()
  const id = useId()
  const saved = sites.join('\n')
  const [text, setText] = useState(saved)
  const [editing, setEditing] = useState(false)
  const shown = editing ? text : saved
  return (
    <div className="stack-tight">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        aria-describedby={id + '-hint'}
        className="textarea site-list"
        rows={4}
        value={shown}
        placeholder="youtube.com"
        onFocus={() => {
          setText(saved)
          setEditing(true)
        }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          setEditing(false)
          const next = parseSiteList(text)
          if (next.join('\n') !== saved) onSave(next)
        }}
      />
      <span id={id + '-hint'} className="muted small-text">
        {t.options.siteListHint}
      </span>
    </div>
  )
}

// ---------- other settings ----------

function OtherSettings() {
  const { t, lang, setLang } = useI18n()
  const o = t.options
  const hours = useLive(async () => (await repo.getSetting('calendarHours')) ?? DEFAULT_CALENDAR_HOURS, [], DEFAULT_CALENDAR_HOURS)
  const window = useLive(repo.getDayWindow, [], repo.DEFAULT_DAY_WINDOW)
  const setHours = (patch: Partial<typeof hours>) => {
    const next = { ...hours, ...patch }
    const clamp = (v: number) => Math.min(24, Math.max(0, Math.round(v)))
    const start = clamp(next.start)
    const end = clamp(next.end)
    if (end > start) void repo.setSetting('calendarHours', { start, end })
  }
  const setWindow = (patch: Partial<typeof window>) => {
    const next = { ...window, ...patch }
    if (isValidTime(next.start) && isValidTime(next.end) && next.end > next.start) void repo.setSetting('dayWindow', next)
  }
  return (
    <div className="stack">
      <div className="row">
        <span className="grow">{o.calendarHours}</span>
        <NumberField className="num small" min={0} max={23} step={1} ariaLabel={o.from} value={hours.start} onChange={(v) => v !== null && setHours({ start: v })} />
        <span>–</span>
        <NumberField className="num small" min={1} max={24} step={1} ariaLabel={o.to} value={hours.end} onChange={(v) => v !== null && setHours({ end: v })} />
        <span className="muted small-text">h</span>
      </div>
      <p className="muted small-text">{o.calendarHoursHint}</p>
      <div className="row">
        <span className="grow">{t.day.windowLabel}</span>
        <TimeInput value={window.start} onChange={(v) => setWindow({ start: v })} />
        <TimeInput value={window.end} onChange={(v) => setWindow({ end: v })} />
      </div>
      <div className="row">
        <span className="grow">{t.language}</span>
        <select value={lang} aria-label={t.language} onChange={(e) => setLang(e.target.value as Lang)}>
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  )
}

/** Exams red, quizzes orange, class works blue: change them here. */
function DeadlineColors() {
  const { t } = useI18n()
  const o = t.options
  const saved = useLive(() => repo.getSetting('deadlineColors'), [], null)
  return (
    <div className="stack-tight">
      <h3>{o.deadlineColors}</h3>
      {DEADLINE_GROUPS.map((g) => (
        <div key={g} className="row">
          <span className="grow">{o.deadlineKinds[g]}</span>
          <ColorPicker
            value={saved?.[g] ?? null}
            auto={DEFAULT_DEADLINE_COLORS[g]}
            label={o.deadlineKinds[g]}
            autoLabel={t.goalsScreen.autoColor}
            onChange={(color) => {
              const next = { ...(saved ?? {}) }
              if (color) next[g] = color
              else delete next[g]
              repo.setSetting('deadlineColors', next)
            }}
          />
        </div>
      ))}
    </div>
  )
}
