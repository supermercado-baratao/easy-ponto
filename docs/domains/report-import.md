# Report import: migrating from another system

Code: `src/models/time-card-report/`, `src/models/synchronization/_utils/report.ts`, `src/models/synchronization/_utils/shift-pattern.ts`, `configuracoes/importacao/` (`_components/report-import/`).

The store uses Secullum today, so importing its **Cartão Ponto** report (`.xls`, `.xlsx` or `.csv`) is a migration aid, not part of the regular flow: it brings over what the device doesn't have (department, position, admission date, payroll number, schedule) and the punches added by hand in Secullum.

## Adapters

- Each source system is an adapter behind `TTimeCardReportAdapter`: `read(file)` returns the normalized `TTimeCardReport` (the period, the company data, the users, the schedules, the punch records with the source system's motive of the included ones, the disregarded punches with theirs, the holidays and the justifications by their code in the source system), with the employees identified by name.
- The adapter only reads: matching the users, resolving the codes, motives and holidays and saving belong to `synchronizationModel`, so a new format gets them for free.
- The format is picked in the "Sistema de origem" select next to the import button. A layout the adapter can't read throws `InvalidExcelFileError`.
- To add a format: write the adapter in `src/models/time-card-report/adapters/<system>/` (the parsing, the system's own codes and rules and their tests stay there), add the format to `TIME_CARD_REPORT_FORMATS` and `TIME_CARD_REPORT_FORMAT_LABELS` (`utils.ts`) and register it in `ADAPTERS` (`model.ts`). Today there is only `secullum`.
- Vercel refuses a body over 4.5 MB, so the file is limited to `MAX_REPORT_FILE_MEGABYTES` (4, leaving room for the resolutions sent with it), in the model and in the client.

## Importing

- `importFile` matches the saved users, never the device's, by CPF, or by name when one side has no CPF. It keeps the saved value of a field the report leaves out or empty, and the company registration. It keeps the admission of a readmitted employee when the report has one up to the previous dismissal.
- It creates the punches marked with `*`, which are not in the AFD, disregards the device punches the report disregarded, converts the "Horário de Trabalho" block into shift patterns and creates the justifications.
- Everything is written in a single transaction, and nothing is saved while a code, a motive or a holiday is unresolved.
- It doesn't register the `Falta` of the source system as an absence of the records by exception, and imports no hours bank balance: a source system's totals follow its own rules and the company's rules of that time, so Easy Ponto calculates every balance from its own data.

## Imported schedules

- The schedule becomes a weekly pattern (see [shift patterns](./shift-patterns.md#weekly-patterns-299)) linked to each user, starting on the first day of the report's period: Secullum prints the current schedule, not the one in effect during the period, so no date in the report says when it began.
- The pattern's cycle starts on Monday, and the users with identical weeks share one pattern, named after the workdays and the times of the usual day (e.g. `Seg a Sáb 08:00–16:20`, with ` (2)` when the name is taken), which the company may rename.
- A saved pattern with the same week in effect is reused, and a user already linked to it alone is left as is, so importing again creates nothing. Otherwise the import replaces the user's links from the first day of the period: the ones in effect then end the day before and the later ones are removed.

## The Secullum report

- The adapter reads the report as rows and finds every field by its label, with or without a colon (the company and employee fields sit on the left of the "Horário de Trabalho" block that shares their rows), and the pairs by the `Ent. N`/`Saí. N` columns, whatever their number and position, so a company's choice of fields and totals columns doesn't matter. A field the report doesn't print is undefined, and the registration never comes from the company's "Inscrição".
- Every `dd/mm/yy - <label>` row is a day, the holidays (`feri`) included. A time that lands closer to the previous one after midnight goes to the next day, so a time typed a little before the previous one stays on the day.
- The "Justificativas de alterações" block gives the motive of each included (`I`) and disregarded (`D`) punch.
- A schedule day with more than 3 pairs throws `ReportSchedulePairsError`.

## Justification codes

- The codes are read from the punch cells by their column label. A code in every pair of the day's schedule is a whole day justification, and consecutive whole days with the same code become one interval. A code in some of the pairs is a shift justification with the times of that pair in the imported schedule, or a whole day when the schedule has no such pair.
- `Feriado` (a holiday) and `Falta` are not justifications, and neither is `Folga` (the weekly rest) on a day the imported schedule has no pair. On a workday of the schedule (a rotation or a day the company closed), `Folga` is a code like any other, so the day isn't an absence.
- The match is case-sensitive: `FOLGA`, in uppercase, is a code a company may create.
- A code resolves to the type saved for it in an earlier import (`justification_code_mappings`, by company and report format), or else to the type whose name is exactly the code. Otherwise the import returns the unknown codes, the user picks a saved type for each one in the resolution dialog, and the choice is saved with the import, so each code is asked once.
- "Cadastrar um novo tipo" opens the type form in a dialog, with the code as the name: the type is saved right away and becomes the choice of the code, so the import only links codes to saved types. Removing a type forgets the codes saved for it.
- A justification that overlaps a saved one is skipped: an identical one silently (importing the same report again), a different one counted in the result.

## Motives and holidays

- The motives resolve to the company's punch reasons the same way (`punch_reason_mappings`, by company, format and treatment), except that a motive is grouped and matched to a reason name whatever the case, since the report spells one motive in many ways, and the reason must allow the treatment. A punch without a motive takes `getImportedPunchReason`. "Cadastrar um novo motivo" opens the punch reason form.
- The import creates the included punches not saved yet, gives the reason to the ones an earlier import saved with the generic text and disregards the device punch of the minute of each `D`. A `D` whose punch isn't saved yet is counted in `skippedDisregards`, and the toast asks to synchronize the device and import again.
- The holidays of the report (the `feri` rows and the `Feriado` code) must be saved, an optional one included: the dialog lists the dates without one, and "Cadastrar feriado" opens the holiday form with the date.
- The import's punch treatments are saved as events of source `import` (see [punch records](./punch-records.md)), and its other changes in the activity log with source `import`.
