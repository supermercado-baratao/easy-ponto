# Report import: migrating from another system

Code: `src/models/time-card-report/`, `src/models/synchronization/_utils/report.ts`, `src/models/synchronization/_utils/punch-check.ts`, `src/models/synchronization/_utils/shift-pattern.ts`, `configuracoes/importacao/` (`_components/report-import/`).

The store uses Secullum today, so importing its **Cartão Ponto** report (`.xls`, `.xlsx` or `.csv`) is a migration aid, not part of the regular flow: it brings over what the device doesn't have (department, position, admission date, payroll number, schedule) and the punches added by hand in Secullum.

## Adapters

- Each source system is an adapter behind `TTimeCardReportAdapter`: `read(file)` returns the normalized `TTimeCardReport` (the period, the company data, the users, the schedules, the punch records with the source system's motive of the included ones, the disregarded punches with theirs, the holidays and the justifications by their code in the source system), with the employees identified by name.
- The adapter only reads: matching the users, resolving the codes, motives and holidays and saving belong to `synchronizationModel`, so a new format gets them for free.
- The format is picked in the "Sistema de origem" select next to the import button. A layout the adapter can't read throws `InvalidExcelFileError`.
- To add a format: write the adapter in `src/models/time-card-report/adapters/<system>/` (the parsing, the system's own codes and rules and their tests stay there), add the format to `TIME_CARD_REPORT_FORMATS` and `TIME_CARD_REPORT_FORMAT_LABELS` (`utils.ts`) and register it in `ADAPTERS` (`model.ts`). Today there is only `secullum`.
- Vercel refuses a body over 4.5 MB, so the file is limited to `MAX_REPORT_FILE_MEGABYTES` (4, leaving room for the resolutions sent with it), in the model and in the client.

## Steps (#342)

- `/configuracoes/importacao` imports in steps: the file (the period, the employees found and the ones left out), the registrations (codes, motives and holidays, skipped when nothing is missing), the schedules, the punches to check (skipped when there is nothing to check) and the review. The steps belong to the domain, so a new format gets them without changes.
- The schedules step opens only the groups to check: the ones without any schedule and the ones whose punches don't follow the schedule of the report. The others stay in a closed section, and a button gives the schedule of the report to everyone (#361).
- After the import, the page shows the totals, who was left without a schedule and the next pages, since the imported days bring new pending items.
- Nothing of the report is saved before the confirmation in the review. Only a type, a reason or a holiday the editor registers in the second step is saved right away, since it has its own form; its link to the code or the motive waits for the import.
- The file stays in the browser and goes again in each step, so the server keeps no data of the employees between them.
- The review and the import make the same plan (`_utils/report-import.ts`). The review gives a token of everything the plan saves or replaces, and the import makes the plan again and refuses another token (`ImportReviewOutdatedError`), so the editor never confirms something they didn't see. A new kind of data in the plan goes into the token too.

## Punches to check (#343)

- The step only suggests: the data doesn't prove a failure of the clock, so nothing changes without a choice, and the reason of the report is the default. What it shows never depends on the choices made in it, so it stays the same on the way back.
- **Possible clock failure**: a stretch of a day of at least 30 minutes without any punch of the clock, the ones of the employees left out of the report included, in which at least 5 employees had punches included. The limits come from a real report of 14 months, in which they give 7 stretches, while 4 employees give 20, most of them the lunch break of a normal day. A punch included in a minute in which the clock recorded someone is out, since the clock was working. The stretch never crosses midnight, and without a punch of the clock before or after it, it is measured from or to an included punch, so the night and the closed days don't count.
- The editor picks a reason of the company for the stretch, the ones of a clock failure first, and may take employees out of it. The choice is of these punches, so it is never saved as the reason of the motive for the next imports.
- **Inconsistencies**: an included punch up to 5 minutes from another of the employee, the days left with an odd number of punches (up to yesterday, grouped like in [punch records](./punch-records.md#grouping-by-day)) and the whole day justifications on days with punches. The corrections of the [justifications](#justification-codes) already imported are listed here too. The punches of the clock that only the report has count too, or every day would look incomplete before the first synchronization.
- The editor may leave out a punch or a justification the import would create, or the correction of a justification. It is not remembered: the next import shows it again.
- When the data changes along the steps, the choices of what the step no longer lists are dropped, since nothing on the page could undo them, and a new item brings the editor back to the step before the review.
- **Importing again**: the included punches already saved take part in the stretches, and change only when their last treatment was an import: one treated by hand, or included by a request, keeps its reason. A punch of an earlier import that the report no longer has is listed, never removed.

## Importing

- The import matches the saved users, never the device's, by CPF, or by name when one side has no CPF. It keeps the saved value of a field the report leaves out or empty, the company registration included. It keeps the admission of a readmitted employee when the report has one up to the previous dismissal.
- It creates the punches marked with `*`, which are not in the AFD, disregards the device punches the report disregarded, saves the schedules the editor chose and creates the justifications.
- It never creates, changes or disregards a punch of a closed hours bank period, and the review counts the ones that stay out.
- Everything is written in a single transaction, and nothing is saved while a code, a motive or a holiday is unresolved.
- It doesn't register the `Falta` of the source system as an absence of the records by exception, and imports no hours bank balance: a source system's totals follow its own rules and the company's rules of that time, so Easy Ponto calculates every balance from its own data.

## Imported schedules

- The report only has the current schedule of the source system, so it never replaces the saved links on its own (#342). The employees are grouped by the schedule of the report and the patterns of their links in the period or after it, and the editor chooses for the group or for one employee:
  - **Keep the current schedule**, the default of whoever has a link in effect in the period or after it (and of whoever has no schedule in the report): no link changes.
  - **Choose a pattern of the app**, offered only when there is one, with the start, the fixed days off and, by the pattern, the week, the cycle day or the stage. The link goes up to the end of the pattern, when it has one.
  - **Create with the schedule of the report**, the default of whoever has none.
  - **Set by periods**, only for one employee (#345): as many periods as needed, each with a pattern, its start, its end and its fixed days off, since the schedule may have changed during the months of the report. Two periods can't overlap.
- The pattern and the schedule of the report replace the links from the start: the ones in effect end the day before and the later ones are removed, with the days adjusted on them. The step and the review name each one before the import. A link that already gives the same days stays as is, with its stage marks and adjustments, so importing again changes nothing.
- The periods take only their own days: a link they cut ends the day before, starts the day after or is left in two, on the same days of its cycle and in the same stage, and only a link wholly inside a period is removed. The later part keeps the saved link and the earlier one becomes a new link, each with its stage marks and adjusted days.
- Each employee also gets suggestions read from the punches of the report: the stretches in which the entry and the exit of each weekday stayed the same. They change nothing until the editor uses one, because the punches show the times made and not the ones agreed: daily overtime looks like a schedule.
  - A day matches within 30 minutes of the usual entry and exit of its weekday, a stretch has at least 4 weeks, and a new one starts only when it explains more than 10 days. In a real report of 15 months and 38 employees, smaller limits split a schedule at every atypical week.
  - A stretch under 4 weeks or with fewer than 70% of the days matching is shown as "Sem padrão claro", as two thirds of that report's were.
  - The days with a missing punch, the holidays and the justified days don't count. The last stretch stays open only when the employee still punches at the end of the report and has no later link.
  - A suggestion uses the closest pattern of the app, with the weekdays not worked as fixed days off, or creates one with the times of the punches, rounded to 5 minutes. Only the weekly patterns of one week without month periods or a rotation are compared, since the base times of the others aren't their whole schedule.
  - The step warns when the punches don't follow the schedule of the report.
- The schedule of the report still tells a whole day justification from a shift one, whatever the choice: the source system wrote the codes by it.
- The schedule of the report becomes a weekly pattern (see [shift patterns](./shift-patterns.md#weekly-patterns-299)) linked to each user, starting on the first day of the report's period: Secullum prints the current schedule, not the one in effect during the period, so no date in the report says when it began.
- The pattern's cycle starts on Monday, and the users with identical weeks share one pattern, named after the workdays and the times of the usual day (e.g. `Seg a Sáb 08:00–16:20`, with ` (2)` when the name is taken), which the company may rename.
- A saved pattern with the same week in effect is reused, except one with month periods or a monthly rotation, whose base times aren't its whole schedule.

## The Secullum report

- The adapter reads the report as rows and finds every field by its label, with or without a colon (the company and employee fields sit on the left of the "Horário de Trabalho" block that shares their rows), and the pairs by the `Ent. N`/`Saí. N` columns, whatever their number and position, so a company's choice of fields and totals columns doesn't matter. A field the report doesn't print is undefined, and the registration never comes from the company's "Inscrição".
- Every `dd/mm/yy - <label>` row is a day, the holidays (`feri`) included. A time that lands closer to the previous one after midnight goes to the next day, so a time typed a little before the previous one stays on the day.
- The "Justificativas de alterações" block gives the motive of each included (`I`) and disregarded (`D`) punch.
- A schedule day with more than 3 pairs throws `ReportSchedulePairsError`.

## Justification codes

- The codes are read from the punch cells by their column label. A code in every pair of the day's schedule is a whole day justification, and consecutive whole days with the same code become one interval. A code in some of the pairs is a shift justification, or a whole day when the schedule has no such pair.
- `Feriado` (a holiday) and `Falta` are not justifications, and neither is `Folga` (the weekly rest) on a day the imported schedule has no pair. On a workday of the schedule (a rotation or a day the company closed), `Folga` is a code like any other, so the day isn't an absence.
- The match is case-sensitive: `FOLGA`, in uppercase, is a code a company may create.
- A code resolves to the type saved for it in an earlier import (`justification_code_mappings`, by company and report format), or else to the type whose name is exactly the code. Otherwise the import returns the unknown codes, the user picks a saved type for each one in the registrations step, and the choice is saved with the import, so each code is asked once. The step shows how many days each code covers, with examples, and what the chosen type does, and says that `Folga` there isn't the weekly rest (#361).
- "Cadastrar um novo tipo" opens the type form in a dialog, with the code as the name: the type is saved right away and becomes the choice of the code, so the import only links codes to saved types. Removing a type forgets the codes saved for it.
- A shift justification takes the times of that shift in the schedule the employee has on the date once the import is saved, adjustments, month periods and the choice of the schedules step included (#344). The report only has the current schedule of the source system: in a real report, 108 of 179 had other times. A day whose schedule has another number of shifts keeps the times of the report, and the review lists it. The holidays are read as the day would be without them.
- The justifications an earlier import saved with the times of the report are corrected, only in their times, each with its event in the activity log. One with any other times, type or date was changed by the editor, so it stays. Nothing is corrected in a closed hours bank period, nor when the new times would overlap another justification: the review lists both.
- A justification that overlaps a saved one is skipped: an identical one silently (importing the same report again), a different one listed in the review.

## Motives and holidays

- The motives resolve to the company's punch reasons the same way (`punch_reason_mappings`, by company, format and treatment), except that a motive is grouped and matched to a reason name whatever the case, since the report spells one motive in many ways, and the reason must allow the treatment. A punch without a motive takes `getImportedPunchReason`. "Cadastrar um novo motivo" opens the punch reason form.
- The import creates the included punches not saved yet, gives the reason to the ones an earlier import saved with the generic text and disregards the device punch of the minute of each `D`. A `D` whose punch isn't saved yet is counted in the review, which asks to synchronize the device before importing.
- The holidays of the report (the `feri` rows and the `Feriado` code) must be saved, an optional one included: the step lists the dates without one, and "Cadastrar feriado" opens the holiday form with the date.
- The import's punch treatments are saved as events of source `import` (see [punch records](./punch-records.md)), and its other changes in the activity log with source `import`.
