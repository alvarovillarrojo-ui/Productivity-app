# CLAUDE.md: guide for working on this project

**MyLife** (formerly "12 Week Tracker"; renamed 2026-12-20): a personal **12 Week Year** execution tracker: a local-first React +
TypeScript + Vite PWA. Live at https://alvarovillarrojo-ui.github.io/Productivity-app/
(repo `alvarovillarrojo-ui/Productivity-app`, branch `main`).

## Working with the owner

- A finance student, **not a software engineer**. Explain in plain words, with
  step-by-step instructions to run and check things.
- **Plan first, then build** in small steps. Ask only real decisions
  (`AskUserQuestion`), with a recommended option.
- After each step, report:
  - what changed
  - what was checked
  - how to try it
- **Never deploy yourself.** The Pages workflow runs only when the owner
  clicks *Run workflow*
  (https://github.com/alvarovillarrojo-ui/Productivity-app/actions/workflows/deploy.yml).
- **After a deploy:**
  - Verify via the GitHub API that the run succeeded on the right SHA.
  - Check that the live bundle contains new strings.
  - Run a quick live test with throwaway data, then delete it.
  - Updates (src/main.tsx, `virtual:pwa-register`): the installed app checks
    for a new version on open, when it comes back on screen and every hour,
    and reloads itself. Copies from before 2026-11-30 need one manual reload
    (or close and reopen) to get this.

## Commands (Windows)

- PowerShell blocks `npm` scripts: use **`npm.cmd`** (`npm.cmd run dev`,
  `npm.cmd test`). In Bash, `npx` works.
- Dev server: **http://localhost:5180** (strictPort; `.claude/launch.json` → "dev").
- Checks before every commit:
  - `npx tsc -b`
  - `npx vitest run`
  - `npm run build` (then `rm -rf dist`)
- Git lives at `/c/Program Files/Git/cmd`, so add it to PATH in Bash.
  - Use a repo-local identity.
  - Commits are small, conventional, and **end with the Co-Authored-By line**.
  - Push after every step.

## Rules

- **Every UI text exists in English and Spanish.** `src/i18n/en.ts` defines
  the structure, and `es.ts` must match it (TypeScript enforces this). The
  owner uses Spanish.
- **Privacy:**
  - The app never sends data anywhere.
  - `private/` (the owner's real plan `cycle1_plan.json` and
    `cycle1_deadlines.ics`), exports and backups are git-ignored.
  - Before committing, check that nothing in `private/` is staged.
- **Storage:**
  - All storage access goes through `src/data/repo.ts`.
  - Schema changes add a new `this.version(n)` in `src/data/db.ts`
    (currently v12). New record fields are optional, so old data and backups
    still load.
  - Add every new field and table to the backup checks: `FIELDS` and
    `OPTIONAL_TABLES` in `src/logic/exchange.ts`.
  - Backups also carry the user's settings (`BACKUP_SETTING_TYPES` in
    exchange.ts; `repo.exportSettings` / `restoreSettings`). A new setting
    that is the user's (not device-only) goes there too. The Backup card is
    always shown, even with no cycle.
- **Logic:** pure logic lives in `src/logic/*.ts` with Vitest tests (~235).
  Keep calculations there, not in screens.
- **Editing files by script:** in Node, use `s.replace(a, () => b)`, because a
  string replacement treats `$&` and `$'` as special. Prefer the Edit tool
  for small changes.

## Structure

```
src/data/       types.ts (all shapes), db.ts (Dexie), repo.ts (only storage access), hooks.ts, useLive.ts, files.ts
src/logic/      metrics, weeks, taskActions (recurring blocks, isBlock), calendar, day (free time, radar, lagging),
                habits, focus (pomodoro), study (grades, hours), exchange (import/export/backup), ics, claudePrompt,
                projects, upcoming (Home "what's coming"), areas (colours, calendar groups), weekPlan (Sunday planner), reminders
src/screens/    Home, Day (opening/closing/week → WeekPlanner), Tasks (+HabitsPanel, RoutinesPanel), Calendar, Studies, Projects, Focus, Goals, Tracking, Options, Data, About, setup/
src/components/ TaskRow, TaskDetail (task panel), StatusButtons (+StatusBadge), CausePicker, QuickAdd, Modal, ColorPicker,
                DeadlinesCard, UpcomingCard, ClassWorksCard, DayTimeline, WeekView (Calendar + planner), TaskWindow (block → its tasks), CalendarItemButton, BlockTasks (+BlocksToFill), AreasEditor, sound,
                useCalendarEvents (events + exams), FocusRunner (+FocusBadge), AutoRecurring, SubjectSelect …
```

The app shell (`App.tsx`) is a sidebar on computers and a bottom bar + "More"
sheet on phones. The style lives in `src/styles.css`: calm & modern, Inter
font bundled, indigo accent, CSS variables at the top.

## Key concepts (decided with the owner)

- **Cycle → goals → tactics.** A tactic has:
  - times per week, or a **schedule** (days, time, hours)
  - a **minimum version** (worth ½)
  - **"Show on Home"**
- **Automatic blocks** (redone with the owner, logic/taskActions.ts `planRecurring`): named like their tactic
  ("Estudiar"), with NO number anywhere (the owner removed "2 de 3"). Old "Name (2/3)"
  titles are stripped once at start (`repo.normalizeBlockTitles`). Only BLOCKS of the tactic count towards the
  week's number (tasks of the tactic don't). Lowering the times per week or switching the tactic off removes the
  extra UNUSED blocks (todo, day not passed, nothing inside, no time/pomodoros, never changed: updated_at =
  created_at; a tactic rename keeps updated_at). This week and next week are always prepared (`weeksToPrepare`).
- **Focus picker:** "Solo hoy" (default: dated today or a multi-day block covering today) / "Otro día…" (a day of this week) /
  "Toda la semana"; sorted by day, then time, then priority (`byWhen`).
- **Blocks vs tasks:**
  - Items created automatically from tactics are **blocks** (`kind: 'block'`).
    They live in the calendar and are marked ✓ ½ ✗ **only in Day → Closing**
    (today's, earlier unmarked ones of this week, those without a fixed day,
    and last week's still unmarked ones).
  - **Tasks** (`kind: 'todo'`) are things to do, tickable anywhere.
  - Older items are recognised as blocks by their title (`isBlock`).
- **Repeating tasks** (Tasks → "Se repiten", `routines` table): each active
  routine creates one normal task (`kind: 'todo'`) per week, on its weekday
  or with no day. `every`: week (missing), `2weeks` (counted from
  `start_week`, a Monday) or `month` (`month_day`; 31 → last day of short
  months); `routineDateInWeek` says the day or 'skip'. They are created with the tactics' blocks
  (`ensureRecurringTasks`) and remembered as `week|r:<id>` in
  `recurring_generated`. A task with no date simply means "this week".
  Routines can be edited in place ("Editar", `RoutineForm`); a change only
  affects tasks not yet created.
- **Projects** (`/projects`, `projects` table, logic/projects.ts): any life
  project. Steps are normal tasks with `project_id` (in the week of their
  date, or this week) and inherit the project's tactic (they count in that
  goal's %), subject and exam. Progress = steps done (½ partial) ÷ steps, or
  `manual_progress`. The deadline is a `project:<id>` deadline event
  (calendar, radar). Deleting a project keeps its steps.
- **Execution %** = (done + ½·partial) ÷ (done + partial + missed + overdue).
  Target 85%. Tasks with no tactic ("Other") don't count. A tactic with `not_counted`
  (Objetivos: "Cuenta en ejecución" off) is calendar only: its blocks are not marked in Closing
  and not in the % (`notCountedTactics`), but still add hours. **Tasks inside a
  block (`block_id`) don't count on their own** (`insideBlock`, decided with
  the owner): only the block counts, in % and in goal hours.
- **Fail causes** on ✗: Planificación · Imprevisto · Energía · Sentido.
- **Tasks inside a block:** a task can have `block_id` (what you will do in
  that session). In the calendar (and Home's mini calendars) the block lists
  its tasks as ☐/☑ lines (tap the box to tick); they are not repeated on
  their own. Tasks are put in blocks from the calendar block, the task panel
  ("Bloque del plan"), Day → Opening (today's blocks) and Day → Closing
  (today's and tomorrow's).
- **Task priority & panel:** `priority` high/medium/low (none = medium; dot
  red/amber/grey); lists sort high first (`byPriority`). Tapping a task's
  title opens `TaskDetail` (all fields, long notes 📝, block).
- **Home:** Notas (the inbox), Today + Tomorrow mini calendars (`DayTimeline`), open
  tasks, and "Lo que se acerca" (`UpcomingCard`, logic/upcoming.ts): exams,
  class works, projects and other deadlines, filtered by range, type, subject
  and goal (`upcomingFilter` setting). There is no add-task box on Home.
- **Colours & areas** (logic/areas.ts, components/AreaColorFields.tsx):
  events, blocks and tasks can have an area (`category_id`) and their own
  colour (events `custom_color`, tasks `color`). Tasks/blocks:
  own → area → goal → grey (`resolveTaskColor`, `useTaskColors`); events:
  own → area → type. The calendar's "Mostrar" has one switch per goal,
  Uni, Deadlines, one per other area (`area:<id>`) and Resto; an area wins
  over the goal (`groupOfItem`). UI word: "Área" everywhere. The fixed areas are
  Uni (also `class` events), Día a día, Viajes and **Deadlines** (all exams,
  quizzes, projects, group work, deliverables and `deadline` events; the old
  "Entregas" is renamed, the old "Exámenes" area is hidden and no longer
  created). They have `fixed` set, are created at start, and can't be
  deleted. The user can add more. Exam events read "Type · Subject · title"
  ("Proyecto · Finanzas · Entrega 1").
- **Calendar create window:** tapping an empty slot opens one form with a
  **"Del ciclo"** switch (only inside the active cycle): on = a cycle task
  (goal/tactic, priority, day, time, hours, subject, notes); off = an event.
  Events and tasks have **Duplicar** (a copy opens to change date/time; a
  block's copy is a block). With Del ciclo on, "Una tarea" or "Un bloque"
  (optional "Sin hora"): a block (`kind: 'block'`, marked in Closing, counts
  in %) goes alone or with tasks inside (new lines + existing week tasks),
  by `repo.createSession`; moving a block's day moves its tasks (`updateTask`);
  each new line inside can have its own subject (`InsideItem`), so a
  session can mix subjects.
- **Options** (`/options`): areas & goal colours (`AreasEditor`), classes =
  events grouped by same title (`groupEventsByTitle`; change time/type/area/
  name or delete all at once via `repo.updateEvents`/`deleteEvents`),
  pomodoro sound (`focusSound`: tone, volume, repeats; components/sound.ts)
  and lengths, calendar hours (`calendarHours`), day window, language.
- **Focus:** each task in the picker reads "title · day time · duration ·
  subject"; "Estás con" links to each subject's page, opens the task/block
  (TaskWindow) and has the studied topic's notes (saved in `Topic.notes`, with
  Ampliar). A block's subject = its own, else those of its tasks inside
  (`subjectIdsOf`: its own subjects + those of its tasks inside), also shown on calendar boxes. A block can have
  several subjects, each with topic/exam and a note (`subject_items`, components/BlockSubjects.tsx: FIRST in the block
  windows, then the tasks inside, area + colours at the bottom with 3 fewer swatches = 2 lines, `fewer`);
  Calendar boxes list a block's subjects one per line (dot + name + note), like the tasks inside.
  A subject can come back in a block (another topic). **Focus with a block of several lines**: "Ahora estoy con"
  = one chip per line (subject · topic); the pomodoro carries that subject/topic (FocusState.subjectId…, switchable
  mid-pomodoro via `switchFocusTask` with the same task); sessions saved with `own_subject` count for that subject
  and are taken off the block's own subject in `studyPieces` (the block keeps all minutes for goal hours).
  **Blocks of several days** (`end_date`, "Hasta" in the block windows): one item per covered day in
  "Todo el día" (`calendarItems`, `lastDayOf`); counts once by `planned_date`; moving it keeps its length.
  `subjectItemsPatch` keeps `subject_id`/topic (= the first, which gets the hours) and `subject_ids` in sync (no emoji: the owner asked for none on new labels).
  The next pomodoro starts by itself after a break (`autoStart`
  in focusSettings, switch in Options). Pick a task (filter: all / study / one goal) and set its subject
  there, or one of today's calendar events (saved as a free pomodoro with
  `label` = event title), or free focus.
- **Calendar events** have a type (`class` / `deadline` / `other`).
  - They repeat with `repeat_weekly` (= repeats) + `repeat_every`
    (week if missing / `2weeks` / `month` = same day of the month,
    `eventDates`); the form has a "Se repite" select.
  - **Layers** (`layoutDay` + `layoutBox`, decided with the owner, never
    side-by-side columns): each item goes one layer above what it overlaps,
    10% further right (max 30%); if it starts less than a title line after
    the box below, it moves down that line (`top`), like a pile of cards, so
    every title reads. Short boxes (40 min or less) show "HH:MM title" on one line.
  - Only deadlines and subject exams reach the **deadlines radar** (3 weeks;
    shown in Day → Opening; Home uses "Lo que se acerca" instead).
  - The `.ics` import asks for the type.
  - Exams and their extra dates have `duration_hours` (typed in minutes in
    the exams table, empty = 60 min; `examEndTime`).
- **Focus screen:** the "Mostrar" filter sits above the task picker.
  **Floating notch** (components/FloatingTimer.tsx, Document
  Picture-in-Picture, Chrome/Edge on a computer only; inside the app the
  sidebar badge stays as it is, decided with the owner): "Ventana flotante"
  opens a thin dark bar (360×34) always on top (the owner puts it at the top of
  the screen) that ALWAYS shows everything on one line: clock (red = focus,
  green = break) · subject (or the break name) · task (full text on hover)
  and pause/resume. `FloatingTimerHost` is mounted in App.
  **Switching task mid-pomodoro** (`switchTask` in logic/focus.ts,
  `repo.switchFocusTask`): picking another task while it runs saves the
  minutes so far on the old task (a not-completed session) and the clock
  goes on; `recordedMs` makes the last task get only the rest of the round
  (10 + 15 = 25). The screen offers "Marcarla como hecha" for the old one.
- **Colours:** `PICKER_COLORS` (components/colors.ts) has 31 colours, and
  `ColorPicker` adds "Otro color…" (native colour input, any #rrggbb).
- **Task notes** show under the title (`TaskNotes`: 2 lines, tap to edit
  in place, "+ nota" when empty) in task lists, inside blocks and in the
  block window.
- Phone notifications: discussed, the owner cancelled them for now
  ("centrarnos en el ordenador").
- **Habits** (Atomic Habits + the 7 Habits categories) and **Focus**
  (pomodoros) have their own numbers and don't change execution %.
- **Hours** are always shown as hours and minutes ("55 min", "1 h 30 min"):
  `formatHours` (logic/metrics) and `formatMinutes` (logic/day).
- **Sunday planner** (menu "Planificar semana" = `/plan` → Day → "Semana" tab, `WeekPlanner`, logic/weekPlan.ts):
  plan the week on Sunday, then adjust it day by day. A switch "Esta semana /
  Semana siguiente" (`PlanTarget`); it opens on next week on Sat/Sun and on
  this week Mon–Fri (`defaultPlanTarget`). Order (decided with the owner):
  - what's coming (`UpcomingCard`, with filters);
  - the week calendar: the same `WeekView` as the Calendar screen (hour
    column + 7 days), with each day's free time under its name (`freeOf`,
    `freeByDay`, inside the day window); a block opens TaskWindow;
  - ① place the cycle's blocks without day/time (`unplacedBlocks`): day chips,
    a free time is suggested (`suggestTime`), then "Colocar";
  - ② tasks inside the placed blocks (`placedBlocks` → `BlocksToFill`);
  - ③ day-to-day tasks (`looseTasks`): move last week's open ones ("→ Semana
    N": they lose day/time/block), add, give each a day with chips and,
    once it has a day, an optional time (it then shows at its hour);
  - "Semana planificada", then the previous week's review, folded (execution
    by goal, fail causes + a tip, study hours, pomodoros, a reflection).
- **One block window everywhere** (decided with the owner): Home, Day, the planner and Focus open the
  Calendar's `TaskDialog` through `TaskWindow` (subjects, tasks inside, notes, day/time, Duplicar, Borrar,
  area/colour); Supr deletes in every window. A stretch/drag ignores the click that follows (`lastDrag`).
- **Subject colours:** every subject gets its own colour (`distinctSubjectColors`, `SUBJECT_PALETTE`, saved at
  start and on create; repeats fixed once per device, `subjectColorsFixed` in localStorage).
- **Hours per subject and week** (`SubjectWeekHours`: Studies with ‹ ›, and the planner): planned =
  `plannedSubjectHours` (a block shared equally between its lines), done = `studyHours` with `weekRange`.
- **Automatic backup** (`autoBackup` device setting, components/AutoBackup.tsx): once a day into the chosen
  folder, keeps the last 10 (`pruneFolder`); if the browser forgot the permission, a notice asks for a click.
- **Pomodoros by hand** can be edited ("Editar", `repo.updateFocusSession`) and, for a block, go to one of
  its lines or tasks inside ("Parte del bloque").
- **Filling blocks (most important for the owner):** tapping a block in a
  mini calendar (Home, planner) opens `TaskWindow` → "¿Qué harás en este
  bloque?": pick week tasks or write new ones, each with its OWN subject
  + topic/exam (a block mixes subjects; the subject picked stays for the
  next line), tick them. A switch "Dentro del bloque / Tarea aparte"
  (default inside) makes a new line a normal task instead (same day and
  goal, not in the block, with an optional time so it shows at its hour
  in the calendar instead of "Todo el día"); "Más detalles…" opens the
  task panel. A normal task opens `TaskDetail`. `QuickAdd` also has subject +
  topic/exam (the subject stays for the next task).
- **Deleting a task:** ✕ in Tasks, "Borrar" in the task panel (TaskDetail, so
  everywhere a task opens) and in the calendar's task window.
- **Passing open tasks to another week** (decided with the owner, ONE way:
  Tasks → "Pasar pendientes a la semana N" and the planner's "→ Semana N",
  `repo.passTasksToWeek`, `openToPass`/`passedCopy`): a copy goes to the new
  week (no day/time/block) and the original becomes ✗ Planificación with
  `moved_to_week` (shown "→ pasada a la semana N"; projects ignore it). An open
  twin (same title + tactic) already there is not duplicated. A single task can
  also change week in its panel (TaskDetail "Semana"; it leaves its block).
- **Pomodoros** can be deleted (✕ in Enfoque's list, `repo.deleteFocusSession`,
  takes the minutes off the task); "Descartar" asks first when ≥ 1 min.
  "+ Añadir pomodoros" adds ones done without the timer (`AddPomodoros`,
  `manualStarts`, `repo.addManualFocus`): task or free + subject, day, first
  start, how many, minutes each; full pomodoros with `manual: true`
  ("a mano"), short break between them.
- **Day screen:** no "Empezar/Cerrar el día" buttons and no "Planificado/Reactivo"
  (removed with the owner: they did nothing). The Opening shows a note when week
  tasks have no day/time. Old `mode`/`opened_at`/`closed_at` data is kept.
- **Words:** "Objetivo" = a goal of the cycle; a number to reach is "Meta"
  (Meta 85 %, Meta h/semana, Nota meta).
- **Planner storage:** the reflection and "Semana planificada" are saved in the cycle's
  `week_reviews` ({"3": {note, planned_at}}). On Saturdays and Sundays Home
  shows a reminder until next week is planned (`needsPlanning`).
- **Studies:** subjects with exams (weight %, grade → weighted average), topics
  (status, difficult, notes) and study hours from subject-linked tasks, free
  pomodoros and time logged by hand (`study_logs`).
  - Exam types include **Project** and **Group work**, which can have extra
    dates (`deliverables`); each date is a calendar event `exam:<id>:<dId>`.
  - Tasks, free pomodoros and logs can name a `topic_id` or `exam_id`; the
    subject page shows hours by topic and exam (`studyBreakdown`). Tapping a
    line lists its pieces (`studyEntries`) and each can be moved to another
    topic/exam (`repo.setStudyTarget`).
  - A "Ver horas" selector (this week / this cycle / all, `studyRange`
    setting, default all, `studyRangeFor`) sets which hours the tab shows.
- **Exam period** (logic/examPlan.ts, components/StudyPhases.tsx), built for
  the owner's January finals:
  - Each subject has editable **phases** (`Subject.phases`, `{id, name,
    weight}`; new subjects get "1ª vuelta / Repaso / Simulacro"; old ones get
    a button or copy another's). Phases without weight share what is left.
    A phase can have a `description` (what it is; a 4-line box with "⤢ Ampliar"). Per topic, "⏱ Fases"
    opens `PhaseDetails`: expected hours (`phase_hours`, phase id → h) and
    notes (`phase_notes`) per phase. A phase with hours overrides its share
    of `estimated_hours`; the topic estimate is then the sum and hours left =
    hours of the phases not ticked (`phaseExpected`, `topicEstimate`).
    A phase of a topic is not started / **half done** (`phases_half`, counts
    ½) / done (`phaseState`, `repo.setPhaseState`); the phase ticks have the
    three states too (click forward, right click back). Phase notes are 4-line boxes you can stretch, and
    "⤢ Ampliar" opens them in a big window (`BigNote`, saved on close).
    Topics tick `phases_done`; progress = weights done. With phases the
    topic `status` is DERIVED (none/some/all, kept in sync by
    `repo.setPhases`/`togglePhaseDone`); without phases it is set by hand.
  - Topics: `estimated_hours` (left = estimate × (1 − progress), shown next
    to hours logged) and `weak_points` (text, date, resolved; also added from
    Focus when a topic is chosen). Exams: `topic_ids` (missing = all) and
    `ready_days_before` (default 3) → ready date; risk is measured against it.
  - The subjects file (`subjectsImport.ts`, docs/import_schema.md §4,
    examples/sample_subjects.json) carries phases (+ description), estimates,
    hours and notes per phase (`phase_hours`, `phase_notes` by phase name), phases done,
    weak points, exam topics and ready days; re-importing UPDATES by name
    (phases matched by name, ticks only added, new weak points added),
    never duplicates or deletes.
  - **"Periodo de exámenes" tab** in Estudios (`?tab=period`,
    screens/ExamPeriodTab.tsx, `useExamPlan`): settings (`examPeriod`
    setting: start, weekday/weekend hours, exceptions by date, margin) →
    available hours × margin (execution of the last 4 weeks clamped 50–95 %,
    or by hand) up to each ready date. Traffic light (EDF, shared topics
    count once in the earliest exam): green ≥ 115 % of hours left, amber
    100–115 %, red below. A weekly split per subject creates "📚 Subject"
    blocks (≤ 2 h, no day) for the planner. Home shows `ExamWarning` while
    something is amber/red; the week report has an `exams` block.
- **Progress map** (logic/progressMap.ts, components/ProgressMap.tsx, decided
  with the owner for the January finals): a grid topics × phases per subject.
  Cell: tap = forward (none → half → done → none), right click / long press =
  back, saved at once with "Deshacer"; small = expected hours, dot = notes;
  0 h = "no aplica" (striped, not counted). Row end: topic % + open weak
  points; foot: per phase "done/topics". "Siguiente" = first open cell topic
  by topic, the LAST phase (mock) only once the rest of the topic is done
  (`nextStep`). Header: % done by expected hours, hours done/expected +
  really logged, pace = expected × plannedHours(period start, today) ÷
  plannedHours(period start, ready) (`pace`; hidden without a period start),
  exam date + days to "ready". It REPLACES "Cómo voy" on the subject page;
  Estudios → "Progreso" tab (`?tab=progress`, key **G**) has every subject
  ordered by exam date (nearest open) with a summary row each. Topics are
  reordered with ↑ ↓ (`repo.moveTopic`). "Registradas en temas y exámenes" counts
  only hours on topics and study exams (`mapLoggedHours`): class works (a case,
  a project) and loose hours are left out (decided with the owner). Hours against estimates (the map and each
  topic's "llevas") ALWAYS count all time; only the KPI and "Horas por tema y examen" follow "Ver horas". Escape in a text box keeps what you
  wrote (TextField blurs; inside a window the first Esc only leaves the box).
- **Reminders** (`reminders` table, DB v12, logic/reminders.ts, components/Reminders.tsx):
  text + day + optional time + "show it N days before" (0/1/2/3/7) + done.
  Made on Home (`RemindersCard`); also shown in Day → Opening and Closing
  (Closing adds "Para mañana"). A day shows late (not done), today's (also
  done) and coming ones inside their window (`remindersForDay`). In every
  calendar they are events "🔔 …" (`reminderEvents`, id `reminder:<id>`,
  amber, 30 min at their time or all day); tapping one opens
  `ReminderDialog` (`useReminderOpener`). They take no free time (`busyOn`)
  and are not focus choices. No phone notifications.
- **Week view editing** (decided with the owner): the Calendar screen and the
  planner share the same windows (`useCalendarEditor` in CalendarScreen.tsx:
  create from a slot, edit, duplicate, delete; in the planner a block still
  opens TaskWindow). With the MOUSE (not touch) a timed task/block or a
  one-off timed event can be dragged to another day/time (`canDrag`,
  `dropStart` = 15-min snap, logic/calendar.ts); repeating events and the
  app's own events (`exam:`, `project:`, `reminder:`) can't. A dragged task
  gets the cycle week of its new day (outside the cycle: ignored) and its
  tasks inside move along. The red "now" line (Google style, with a dot) is
  drawn over the events and moves every 30 s. **Ctrl/⌘ + → / ←** = next /
  previous week (or month) in the Calendar, not while typing or with a
  window open. Pulling the **top or bottom edge** of a draggable item
  (`.cal-resize`, `resizeTo`, 15-min steps) changes its start or end
  (tasks: `planned_hours`); `onMove` then gets an `end`.
  **Right click** on an item (Calendar and planner) opens a small menu (`ItemMenu`, `editor.openMenu`): Abrir,
  Duplicar (the copy window opens; `copyTask`) and Borrar (asks first); the app's own events only get Abrir
  (`canCopyOrDelete`).
- **Blocking sites during Focus** (decided with the owner; logic/focusBlock.ts, components/FocusBlockBridge.tsx,
  folder `extension/` = a Chrome/Edge MV3 extension loaded unpacked by the owner, not in the store, not deployed):
  MyLife posts in its own page (`window.postMessage`, type `mylife-focus`) until when a focus round RUNS
  (not breaks/pause) + the lists of Options → "Bloqueo en Enfoque" (`focusBlock` setting, in backups);
  the content script (only on localhost:5180 and the github.io site) passes it to the worker, which sets
  declarativeNetRequest redirects: "Bloquear" → blocked.html (no way in), "Esperar antes de abrir" →
  wait.html (countdown, default 15 s, only while the tab is in view; then open until the round ends).
  Rules end by themselves at the round's end (alarm), even with MyLife closed. Nothing is sent anywhere.
  Extension tests: `extension/*.test.js` (in vitest's include).
- **Tactic "Aplicar cambios a sus bloques"** (Goals, `repo.applyTacticChanges`, `applyTacticPlan`): on request,
  the tactic's NOT STARTED blocks of this and next week (todo, day not passed, nothing inside, no time,
  no pomodoros; even if moved by hand) follow its times per week / on-off / schedule; extra ones go,
  missing ones are made; started ones are never touched.
- **Keyboard shortcuts** (components/Shortcuts.tsx, chosen with the owner):
  I Inicio · D Día · C Calendario · T Tareas · E Enfoque · S Estudios ·
  G Estudios → Progreso · P Planificar semana · ? the list (also a sidebar button). Calendar: H today,
  N new, V week ↔ month, Ctrl+←/→. In a window (not while typing, top window): Supr or D clicks its
  `data-shortcut="delete"` button (it still asks); S clicks `data-shortcut="save"` or else its first enabled `.btn.primary`. Never while typing
  (`ignoreKey`), nor with a window open.
- **Exams vs quizzes vs class works** (`deadlineGroup`, logic/study.ts):
  exams (midterm, final, other) 📖 red, quizzes ❓ orange, class works
  (assignment, project, group) 📝 blue; colours changeable in Options
  (`deadlineColors` setting, in backups). Used in the calendar (no 🚩 on
  them) and "Lo que se acerca" (coloured edge + kind tag; quizzes have their
  own chip, `savedTypes` adds it to old saved filters).
- **Calendar notepad** ("Notas", at the top of the Calendar, above the week): ONE note, always the same (owner's choice), setting
  `calendarNotes` (in backups), saves a second after typing and on blur, "Ampliar" = BigNote.
- **Calendar "+ Nuevo"** button: the same create window as tapping a slot,
  on today at the next full hour (or the first day shown at 09:00).
- **Inbox**, shown as "Notas rápidas" / "Quick notes" (`inbox` table): notes jotted down on Home; dealt with in Day →
  Opening/Closing (→ task today, → this week, or done).
- **Durations are typed in MINUTES** (owner's choice): `MinutesField`
  (components/NumberField) shows/takes minutes but stores hours, so data and
  backups are unchanged. Weekly targets (goals, subjects) stay in hours.
- **Form fields:** use `NumberField` (accepts "3,5") and `DateInput` /
  `TimeInput` (components/DateTimeInput) instead of raw number/date/time inputs.
- **Plan with Claude:** a copy/paste prompt (Data). The app never calls an AI
  itself.

## Testing in the browser pane

- Use localhost and seed data through `await import('/src/data/repo.ts')` in
  the page.
- Replace `window.confirm = () => true` for dialogs.
- Afterwards, delete the `twelve-week-tracker` IndexedDB and reset the
  viewport.
- Check phone width (no element wider than the screen) and the console.
- The owner's real files can be fetched in dev from `/private/…` for realistic
  tests. Never commit them.

## Open items

- The owner ticked "something else" for the Opening but never said what. Ask.
- The owner's scoring differs from the app's (80% target with an amber band;
  the weekly total is the average of the 3 goals). Offered but not built.
