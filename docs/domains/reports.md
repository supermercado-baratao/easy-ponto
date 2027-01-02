# Reports and daily pages

Code: `src/models/period-totals/`, `src/models/absenteeism/`, `src/models/accounting-report/`, `src/models/payroll-export/`, `src/models/daily-attendance/`, `src/models/break-map/`, the pages of the same names, `blocks/period-spreadsheet-button.tsx`.

The reports read the calculated days (see [journey](./journey.md)) and the hours bank (see [hours bank](./hours-bank.md)) and filter the employees with `blocks/users-filter.tsx`.

## Period totals (#217)

- `/totais-do-periodo` sums, for any period (`?inicio=`, `?fim=`, the current month by default, up to `MAX_PERIOD_MONTHS`, 12), the calculated days of each employee: the expected and worked hours, the absences in hours and days, the lateness, the early leaves, the compensation, the excused time and the time discounted from the salary by justification type (#290), the overtime and the night hours by percentage, the suppressed break and rest, the holiday days off, the weekly rests lost and the dates of the holidays lost (a column only when there are any), with the total row, which counts the holidays lost, since the dates don't add up.
- Today is still open and stays out, and so do the employees outside the journey control.
- The values are always the calculated ones, never the ones saved by a closing, so the page warns when the period has days of a closing (the start of the bank left out).
- The page prints and downloads the same table as an `.xlsx`, both reading `PERIOD_TOTALS_FIELDS`.

## Absenteeism (#223)

- `/absenteismo` reads the same days for a period of up to 12 months (the last 12 months up to yesterday by default) and reuses the fields of the period totals.
- The rate is the hours of absence (the unjustified absences, the lateness, the early leaves and the justified time of the types marked `counts_as_absence`) divided by the expected hours with the excused time and the time discounted from the salary added back, since the expected hours leave it out and a medical leave would lower its own base.
- It is shown by month (every month of the period), by employee and by group (a group counts the members of its descendants, and an employee of two groups counts in both).
- The totals by justification type read the excused time and the compensation by type, a whole day being one whose schedule the type covered entirely, and the holidays with punches mark each employee whose 12x36 covers the holiday.
- The page prints and downloads an `.xlsx` with a sheet per table.

## Accounting report

- `/relatorio-da-contabilidade` shows, for the period of the hours report, what the payroll uses from each employee's row: the hours to pay by percentage, the absences discounted from the salary with their days, the weekly rests lost and the dates of the holidays lost (counted in the total row), the night hours by percentage, the suppressed break, the suppressed rest, the on-call and standby hours, the hours under the floor of the bank (both only when there are any), the negative balance discounted at the termination and the dismissal reason, with the CPF and the payroll number, and their totals.
- A closed period shows the saved values. The page prints and downloads the same table as an `.xlsx`.

## Payroll export (#230)

- The totals of the accounting report become the file the payroll system imports, a line per employee and event with a value: the payroll number, the code of the event and the quantity (the hours in decimal, 2h30 being 2.5, rounded to the hundredth, and the days and counts as they are).
- Each total is an event, the overtime to pay and the night hours one per percentage, and its code belongs to the company (one per event and percentage, whatever the format), edited in the "Códigos da folha" sheet, which replaces every code and saves one event in the activity log.
- The sheet lists every event without a percentage and the percentages of the company's bands, of the night work of its regime versions, of the period and of the saved codes, so a code is set before a percentage first shows.
- The payroll matches the employee by the payroll number and the event by its code, so the export refuses the period while a value has neither, which the page lists above the button: leaving them out would drop values from the payroll unnoticed.
- The file is written by an adapter per payroll system (`ADAPTERS` in `model.ts`, `PAYROLL_EXPORT_FORMATS` and `PAYROLL_EXPORT_FORMAT_LABELS` in `utils.ts`), picked in the select next to the button. Today there is only `generic-spreadsheet`, an `.xlsx` with the payroll number as text (keeping its leading zeros) and the quantity as a number; the adapter of the accountant's system is written once they say which one they use and its layout (#171).

## Daily punches (#220)

- An early leave counts only after the day ends, since until then the last exit may be a break. It is a filter of its own, like the late arrival, as the situation of both is the one of the day (#361).
- `/ponto-diario` shows, for one day (`?data=`, today by default and never a later day, since the planning is in `/expedientes` and `/calendario`), each employee under contract on it with one situation, plus `late`, which adds to it, since whoever arrived late is still working or done.
- A day with punches is `working` (an open pair), `on-break` (the break in progress, shared with the break map) or `finished` while in progress, and `odd-punches` or `finished` after it. One without punches is `justified` (a whole-day justification, or partial ones covering the schedule), `holiday`, `day-off`, `no-schedule`, `untracked` (art. 62, only the punches count), `waiting` until the first entry not justified plus the `punch_tolerance`, and `absent` after it. Under the records by exception a day without punches is worked by the schedule, never absent.
- A day is in progress while it is today, or, the day before, while its schedule or its open pair (up to the longest stretch without a break, like the grouping by day) passes midnight, since the shift belongs to the day it started. Its lateness is the arrival past the tolerance, and a day that ended keeps the lateness of the journey.
- The counts filter the table by `?estado=`, since `?situacao=` is the employee's status. The rows outside it are hidden, never left out: an action may take a row out of the count, and its dialog must stay open, with the focus going back to the heading the page marks (`DAY_ACTIONS_FALLBACK_FOCUS`).
- An editor gets the day menu in each row, with the history of every employee read at once.

## Break map (#192)

- `/intervalos` shows, for one day (`?data=`, today by default), the employees with a workday or punches: the breaks of the schedule and the punched ones (the pre-assigned, the nursing and the paid ones told apart), plus, today, the break in progress since the last exit while the schedule still has an entry after it. The schedule of an employee outside the journey control isn't shown, since it is only planning.
- It counts who is on a break at any moment of each half hour, by the schedule and by the punches, and `?horario=` lists who that count counted.
- The law asks for the length of the break, not its time (CLT art. 71), so a punched break that starts more than `max_break_shift` minutes (15 by default) from the closest one of the schedule is only the `off-schedule-break` alert (the paid breaks left out, since the schedule has none), outside the legal ones, saved for the days before today with even punches and shown like the others.
- Its sections take `@container`, so the wide tables scroll inside them instead of widening the layout.
