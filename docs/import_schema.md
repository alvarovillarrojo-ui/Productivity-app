# Import / export file format (schema 1.0)

The app reads and writes plain JSON files. This page describes them so you can
write an import file by hand (or with a spreadsheet or an AI assistant) and
know exactly what an export contains.

There are four kinds of file:

| File | Made by | Read by | What it does |
| --- | --- | --- | --- |
| **Import file** | you | Data → Import | **Adds** goals, tactics and tasks |
| **Week report** (`week_XX_report.json`) | Data → Export a week | Data → Import | Summary of one week; can be imported again |
| **Backup** (`12wt-backup-YYYY-MM-DD.json`) | Data → Backup | Data → Restore | **Replaces** all data |
| **Subjects file** | you (or Claude, from your syllabi) | Data → Import subjects | **Adds** subjects, topics and exams; **updates** the exam-period data of ones you have |

Ready-to-use examples: [`examples/sample_import.json`](../examples/sample_import.json) and [`examples/sample_subjects.json`](../examples/sample_subjects.json).

---

## 1. Import file

```json
{
  "schema_version": "1.0",
  "cycle":  { … },        // optional, see below
  "goals":  [ … ],        // optional
  "tasks":  [ … ]         // optional
}
```

Goals, tactics and tasks refer to each other by **name**, not by id. Names are
matched ignoring upper/lower case and surrounding spaces.

### What importing does

- **Only adds.** Nothing that already exists is changed or deleted.
- If a cycle is **active** in the app, everything goes into it. A `cycle` in
  the file is then ignored (the preview says so).
- If **no cycle is active**, the file **must** have a `cycle`; it is created
  as the active cycle.
- A goal whose name already exists is reused (its target hours are **not**
  changed). Its tactics are matched by name too; new ones are added.
- A task that already exists (same week, same title, same goal and tactic) is
  skipped, so importing the same file twice adds nothing the second time.
  A file may list the same task more than once (e.g. “Run 5 km” on Monday and
  on Wednesday); each copy is matched against one existing copy.
- Before anything is saved, the app shows a **preview**. If the file has any
  problem, nothing is imported and every problem is listed with its place in
  the file (e.g. `tasks[3].week_number`).

### `cycle`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text | yes | |
| `start_date` | `"YYYY-MM-DD"` | yes | Must be a **Monday**. Week 1 starts on this day. |
| `length_weeks` | whole number 1–52 | no | Default `12`. |
| `vision` | text or `null` | no | Private long-term vision. |
| `notes` | text | no | |

### `goals[]`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text | yes | Unique within the file. |
| `description` | text | no | |
| `weekly_hours_target` | number ≥ 0 | yes | Hours per week you aim for. `0` is allowed. |
| `weekly_hours_minimum` | number ≥ 0 or `null` | no | Must not be higher than the target. |
| `tactics` | list | no | See below. |

### `goals[].tactics[]`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `name` | text | yes | Unique within its goal. |
| `description` | text | no | |
| `weekly_frequency` | whole number 1–14 or `null` | no | Times per week. Used by “Generate recurring tasks”. |
| `active` | `true` / `false` | no | Default `true`. Inactive tactics are hidden when adding tasks. |
| `days` | list of weekdays `1`–`7` | no | Schedule: 1 = Monday … 7 = Sunday, e.g. `[1, 3, 5]`. The weekly tasks go on these days and appear in the calendar. Sets the times per week to the number of days. |
| `time` | `"HH:MM"` | no | Start time for the scheduled tasks, e.g. `"16:00"`. |
| `hours` | number ≥ 0 | no | Duration of each scheduled task, e.g. `2`. |
| `minimum` | text | no | Minimum version, e.g. `"20 min easy"`. Doing only this is marked ½ and counts half in execution %. |

### `tasks[]`

| Field | Type | Required | Notes |
| --- | --- | --- | --- |
| `week_number` | whole number | yes | 1 to the cycle’s length. |
| `title` | text | yes | |
| `goal` | text or `null` | with `tactic` | Name of the goal the tactic belongs to. |
| `tactic` | text or `null` | no | Must exist in the file’s goals or in the active cycle. Without a tactic the task is **Other**: shown, but not counted in execution %. |
| `planned_date` | `"YYYY-MM-DD"` or `null` | no | Must fall inside that week (Monday–Sunday). |
| `time` | `"HH:MM"` or `null` | no | Start time; with a date, the task appears in the calendar at that time. |
| `planned_hours` | number ≥ 0 or `null` | no | |
| `actual_hours` | number ≥ 0 or `null` | no | |
| `status` | `"todo"`, `"done"`, `"partial"` or `"missed"` | no | Default `"todo"`. `"partial"` = only the minimum version (counts ½). |
| `notes` | text | no | |

Unknown fields are ignored.

### Minimal example

```json
{
  "schema_version": "1.0",
  "cycle": { "name": "Spring", "start_date": "2027-02-01" },
  "goals": [
    {
      "name": "Fitness",
      "weekly_hours_target": 3,
      "tactics": [{ "name": "Run 5 km", "weekly_frequency": 3 }]
    }
  ],
  "tasks": [
    { "week_number": 1, "title": "Run 5 km", "goal": "Fitness", "tactic": "Run 5 km" }
  ]
}
```

---

## 2. Week report

Data → Export a week downloads two files for the chosen week:

- `week_XX_report.md`: a readable report (execution table, hours, tasks).
- `week_XX_report.json`: an **import file** (same fields as above) plus a few
  read-only extras:

| Field | Meaning |
| --- | --- |
| `kind` | `"week_report"` |
| `exported_at` | Time of export (ISO timestamp) |
| `week`, `week_start`, `week_end` | The week and its Monday and Sunday |
| `cycle` | `name`, `start_date`, `length_weeks`; `vision` **only** if “Include my vision” was ticked |
| `goals` | All goals of the cycle with their tactics |
| `tasks` | All tasks of that week |
| `summary.execution` | `overall` and `by_goal`: `pct` (0–100 or `null`), `done`, `missed`, `overdue`, `upcoming` |
| `summary.hours` | Per goal: `actual`, `target`, `minimum`, `level` (`target` / `minimum` / `below`) |
| `summary.other_hours` | Hours logged on tasks without a tactic |
| `exams` | Only when exams lie ahead (Students → Exam period): `margin` (`factor_pct` used, `source` `execution`/`manual`/`fallback`, `execution_pct`) and `list`: per exam `subject`, `exam`, `date`, `ready_date`, `light` (`green`/`amber`/`red`/`done`), `hours_left`, `hours_available`, `progress_pct`, `weak_points_open`, `topics_without_estimate` |

`summary` and `exams` are ignored when the file is imported.

**Execution %** = (done + ½ × partial) ÷ (done + partial + missed + overdue), where *overdue* means open
tasks whose date has passed, or any open task once the week has ended. Tasks
without a tactic are not counted.

---

## 3. Backup

A complete copy of the app’s data, **with ids**, used only by Restore:

```json
{
  "schema_version": "1.0",
  "kind": "backup",
  "app": "twelve-week-tracker",
  "exported_at": "2026-11-23T18:05:00.000Z",
  "data": {
    "cycles": [ … ], "goals": [ … ], "tactics": [ … ], "tasks": [ … ],
    "habits": [ … ], "habit_checks": [ … ], "events": [ … ], "focus_sessions": [ … ]
  }
}
```

`habits`, `habit_checks`, `events` and `focus_sessions` were added in v0.2;
backups made with v0.1 don’t have them and still restore (as empty lists).
Tasks may also have a `start_time` (`"HH:MM"` or `null`) since v0.2.

Each record has exactly the fields described in
[`src/data/types.ts`](../src/data/types.ts). Before restoring, the app checks
that every record is complete and that every link (goal → cycle,
tactic → goal, task → cycle / tactic) points to a record in the file.
Restoring **replaces everything**; device settings (backup folder, language)
are kept.

Backups are not meant to be edited by hand. To add data, use an import file.

---

## 4. Subjects file

Your subjects, their topics and exams, usually written by Claude from your
course guides (Data → "Import subjects with Claude" gives the instructions to
paste). Example: [`examples/sample_subjects.json`](../examples/sample_subjects.json).

```json
{
  "format": "12wt-subjects",
  "version": "1.0",
  "subjects": [
    {
      "name": "Corporate Finance",
      "info": "Prof., class times, grading…",
      "weekly_hours_target": null,
      "phases": ["Theory", { "name": "Exercises", "weight": 50 }, "Past exams"],
      "topics": [
        { "name": "1. Time value of money", "notes": "NPV, IRR", "estimated_hours": 6,
          "phases_done": ["Theory"], "phases_half": ["Exercises"], "weak_points": ["Growing annuities"] },
        "2. Cost of capital (WACC)"
      ],
      "exams": [
        { "kind": "final", "title": "Final", "date": "2027-01-14", "time": "16:00", "weight": 60,
          "notes": "", "topics": ["1. Time value of money"], "ready_days_before": 3 }
      ]
    }
  ]
}
```

| Field | Required | Meaning |
| --- | --- | --- |
| `name` | yes | Subject name (matched ignoring capitals) |
| `info`, `weekly_hours_target` | no | Practical summary; study hours per week you aim for |
| `phases` | no | How you study its topics, in order. A name, or `{ "name", "weight"?, "description"? }` (weight = % of a topic’s work; phases without one share what is left; description = what the phase is). Missing: a new subject gets “1ª vuelta”, “Repaso”, “Simulacro”; an existing one keeps its phases |
| `topics[]` | no | A name, or `{ "name", "notes"?, "estimated_hours"?, "phase_hours"?, "phase_notes"?, "phases_done"?, "phases_half"?, "weak_points"? }` |
| `topics[].estimated_hours` | no | Hours the whole topic needs (all phases) |
| `topics[].phase_hours` | no | Expected hours per phase, `{ "Phase name": hours }`. A phase given here overrides its share of `estimated_hours`; the topic's estimate is then the sum. Studies → subject → the progress map compares them with what is done |
| `topics[].phase_notes` | no | Notes per phase, `{ "Phase name": "text" }` |
| `topics[].phases_done` | no | Names of the phases already done |
| `topics[].phases_half` | no | Names of the phases half done (they count half in the progress map; a phase also in `phases_done` is done) |
| `topics[].weak_points` | no | Short texts of what is still weak |
| `exams[]` | no | `{ "kind", "title"?, "date", "time"?, "weight"?, "notes"?, "deliverables"?, "topics"?, "ready_days_before"? }` — `kind` is `quiz`, `midterm`, `final`, `assignment`, `project`, `group` or `other` |
| `exams[].topics` | no | Names of the topics it covers (missing = all) |
| `exams[].ready_days_before` | no | Be ready this many days before (default 3) |

**Importing again never duplicates or deletes.** Subjects and topics are
matched by name, exams by title (or type + date). For ones you already have,
only the exam-period data is updated: phases (same name keeps your ticks;
phases not in the file are removed; a description given replaces the old
one), estimated hours, hours and notes per phase (the phases named are
replaced, the others kept), phases done (added,
never unticked), weak points (new texts added), an exam’s topics and ready
days. Everything else (info, notes, dates, grades) stays as it is.
