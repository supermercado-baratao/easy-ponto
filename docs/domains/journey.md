# Journey: the calculation of each day

Code: `src/models/journey/`, `src/models/schedule-acceptance/`, `src/models/exception-absence/`, `src/models/ungranted-break/`, `src/models/nursing-break-period/`, the day menu of `/registros-de-ponto` (`blocks/day-actions/`).

The settings the calculation reads (tolerances, bands, regime) are in [journey settings](./journey-settings.md), the schedule in [shift patterns](./shift-patterns.md).

## The day

- `journeyModel.calculateDays` computes each day (expected hours, worked hours, absence, lateness, early leave, compensation, the excused time and overtime by percentage) from Easy Ponto's punches, the employee's shift days (with the day adjustments), the holidays and the justifications, never from the totals of a source system.
- A day without a link in effect is `no-schedule` and isn't calculated. Only the days under contract count (`isUnderContract`: every contract, never the days between two of them).
- Compensation is the time of a justification that deducts from the hours bank, and the excused time (`journey.excused`) is the time of the schedule each justification that excuses covers, by type: the whole schedule on a day excused whole, and the time two justifications cover only for the first one.
- The tolerances come from the company's journey rules. Today is still open: the alerts and the records by exception skip it.

## Overtime

- The overtime of the day is split by the bands of its kind (a holiday, a day off of the shift, or a workday, including a whole day excused). A kind without bands yet keeps its overtime apart, at `UNBANDED_PERCENTAGE` ("sem adicional" in the UI), instead of guessing one.
- The overtime is a list of `{ percentage, minutes }`, and the tables show a column per percentage of the company's bands and of the period.
- The times of the schedule past the day's normal load are planned overtime (#300), handled like the schedule past a part-time contract: the expected hours and an absence take only the normal load, and the planned overtime is overtime, by the bands and the regime (bank or payment), whenever the punches follow the schedule. The tolerance applies to the full times, so a punch within it keeps the planned overtime, and leaving at the end of the normal load owes nothing.
- The part-time contract's overtime past its weekly hours is computed per week (see [employees](./employees.md#contract-limits-163)).

## Holidays

- A holiday with punches follows the `holiday_treatment` of the regime in effect: `overtime` splits the hours by the holiday bands, `pay` makes them overtime of `HOLIDAY_PAY_PERCENTAGE` (100%, Lei 605/1949, art. 9º) whatever the bands, and `rest` makes no overtime and credits a day off (`journey.holidayRest`) whatever the time worked.
- The day off of `rest` is the fixed `holiday_rest_minutes`, or the usual minutes of the shift day: the workday of the links on that date without the day's adjustment (the holiday itself is usually adjusted to a shorter shift), or their usual workday when that date is a day off.
- A holiday covered by the pay of a 12x36 (`compensatedHolidays`, see [shift patterns](./shift-patterns.md)) is calculated as a day of the schedule instead, marked by `journey.compensatedHoliday` (set on a day to come too) and shown as "Feriado compensado".
- An optional holiday (ponto facultativo) is a day of the schedule (see [holidays](./holidays.md)).
- The punches of who wasn't scheduled for a holiday off have the `unscheduled-holiday` alert, which changes no total: scheduling the employee afterwards only records who should work (#341).

## Lateness and early leave (#217)

- The deficit of a day with punches (the hours due past the tolerance and not made up by the extra time of the day) is split into lateness and early leave, since an agreement may treat them apart.
- The early leave is measured on the schedule (without the justified time) after the last worked minute of each pair, and a pair not worked at all only when nothing was worked after it. The early leave takes up to that measure and the lateness the rest, so the extra time of the day offsets the lateness first.

## Off-schedule punches (#234)

- The deficit only shows a broken schedule when the day ends short, so the days before today with even punches warn of `off-schedule-punch` whatever the balance: a first entry after the start or a last exit before the end past the `punch_tolerance`, or more time missing inside the journey than that, past the breaks of the schedule. The schedule is taken without the justified time, and the worked time includes the nursing, the paid and the agreed nursing breaks (which may be at the start or the end of the journey).
- A break taken at another time with its length is only the `off-schedule-break` of #192 (see [reports](./reports.md#break-map-192)), and arriving earlier or leaving later is overtime.
- The editor accepts the day ("Aceitar horário do dia", `schedule_acceptances`, one per employee and date, with an optional note up to `NOTE_MAX_LENGTH`): the alert leaves `journey.alerts` (and so the pending items), and the day shows "Horário aceito" in the "Alertas" column. It never changes the balance: the lateness is still discounted, and excusing it is a justification.
- Only a day with the alert can be accepted, an accepted one only changes its note, and a day of a closed hours bank period can't change. A change asked in advance is the day adjustment of `/calendario`, which changes the schedule.

## Extra minutes (#355)

- Past the tolerance the whole time of the day counts (CLT, art. 58, § 1º; TST, Súmula 366), so punching a little before the entry or after the exit makes a few minutes of overtime that go unnoticed and add up over the month. The `extra-minutes` alert shows them on the workdays before today with even punches, from 1 minute up to `extra_minutes_limit`. Above it, it is ordinary overtime.
- Only the unplanned overtime counts: the planned one (#300) and the schedule past a part-time contract are left out.
- It never changes the calculation, and it can't be accepted like the off-schedule punches: the minutes were worked. Who repeats it is a [pending item](./pending-items.md).

## Legal limits (#139)

- `findLegalAlerts` checks the limits of the CLT on the schedule and on the punches:
  - `short-meal-break`: a journey over 6 hours whose longest break (never their sum, since two breaks of 30 minutes don't make one of 1 hour) is below `min_break` (art. 71, 1 hour, which an agreement may reduce to `MIN_BREAK_LIMIT`, 30 minutes, art. 611-A, III).
  - `short-rest-break`: a journey over 4 hours and up to 6 without a break of 15 minutes (art. 71, § 1º, fixed by the law).
  - `short-rest-between-journeys`: less than `min_rest_between_journeys` (11 hours, art. 66) from the last exit of the day before to the first entry.
  - `short-weekly-rest`: less than `min_rest_between_journeys` plus 24 hours (35 hours, TST, Súmula 110) from the last exit of the day before a day off without punches (`day-off`; a holiday or an absence doesn't count) to the first entry after it.
  - `long-overtime`: more than `max_daily_overtime` (2 hours, art. 59) in the day.
- The alerts warn, they never block. They are saved only for the days before today (the day in progress still has its breaks to come), with the breaks unchecked on a day with odd punches and the overtime counted on a workday only.
- The break not granted (`journey.suppressedBreak`) is paid for the suppressed time only, with 50% more (art. 71, § 4º), and so is the time missing from the rest between journeys (`journey.suppressedRest`), on the day of the first entry after the rest, since the TST cancelled the OJ 355 of the SDI-1 (#159).
- Each day gets the last exit before it (negative minutes, since it falls on a day before) and whether a weekly rest preceded it, so the calculation of a period starts at least 2 days before it and leaves them out: two days off already make more than 35 hours. The schedule checks only the 11 hours, from the day before.

## Night work (#140)

- Off by default and turned on per regime version, with the period, the reduced hour, the percentage and the extension, saved only when it is on. The defaults are the ones of CLT art. 73: 22:00 to 05:00, the hour of 52min30s and 20%.
- The worked minutes inside the night period (of the night before, of the day and of the next one, since a day runs from 0 to past 1440) are converted by the reduced hour.
- With the extension, the hours after the end of a journey that started by the start of the period are also night hours (TST, Súmula 60, II), except on a day of a pattern with `monthly_compensation`, whose pay already covers them (CLT art. 59-A, parágrafo único).
- They are kept by the percentage of the regime in effect, apart from the worked hours, the overtime and the lateness, which stay in clock hours: the premium is always paid, so the night hours never enter the balance. The tables show a "Noturno" column per percentage when a day has them.

## Records by exception (#167)

- CLT art. 74, § 4º. Off by default and turned on per regime version by its legal basis (`collective` or `written-individual`). It applies to the whole company, so with individual agreements everyone must have signed one, and the accountant confirms it.
- A workday without active punches is worked by the schedule (`journey.exception` `schedule`): its pairs are the ones of the schedule without the justified time, with the night hours and the legal alerts of any other day, and the schedule past a part-time contract stays overtime. A day with punches follows only the punches.
- Today is `pending` until it ends, since the AEJ must not declare hours still to come, and only the days from the admission to the dismissal count, since a link may outlast the contract.
- The `on-leave` status has no dates, so a leave or a vacation needs its justification, or its days count as worked.
- The editor registers the absence of such a day in the day menu (`exception_absences`, one per employee and date), which then follows the absence treatment of the regime. It has no effect while the day has punches or the records by exception are off, and can't change in a closed hours bank period.
- The times of the schedule are never saved as punches: they are marked `bySchedule` for the punch records table (`‡`), the Espelho de Ponto (`X`) and the AEJ (record 05 with the source `X`, without the REP or a reason).
- An employee may have no punch, so without a closing their termination also starts on the first day of a link under them, when it comes before the first punch.

## Pre-assigned breaks (#164, #180)

- A pattern version with `pre_assigned_break` (CLT art. 74, § 2º) counts the breaks of the schedule without punches: only the ones inside a pattern whose version in effect has the option, never the time between two patterns, and the ones of the adjusted day when it has an adjustment.
- Only a day with exactly 2 punches takes them, and only the ones entirely between the two: a punched break always prevails, and an odd number of punches takes none. The legal alerts still check the break, so a schedule below the legal one is still warned of and paid.
- They are never saved as punches: they are merged with the punches for the punch records table (`†`), the Espelho de Ponto (`P`) and the AEJ (record 05 with the source `P`, without the REP or a reason).
- A day whose break wasn't granted is marked in the day menu (`ungranted_breaks`, one per employee and date): the breaks then count as worked, with the alert and the suppressed break, stay out of the marks (and of the AEJ), and the table and the Espelho de Ponto show "Intervalo não concedido". The mark is for the whole day (when only one of the breaks was granted, its punches are included), has no reason and no effect while the day has punched breaks. Only a day with a pre-assigned break taken can be marked, and a day of a closed hours bank period can't change.

## Nursing breaks (#169)

- CLT art. 396. Registered per employee in `/funcionarios` ("Amamentação de ..."): a period of dates, which never overlaps another of the employee, with the start of 1 or 2 breaks of `NURSING_BREAK_MINUTES` (30) agreed with the company (§ 2º). The law limits it to the child's 6 months, which the child's health may extend, so the end isn't checked against it.
- On a workday with punches, their minutes leave the hours due (up to the minutes due), whatever the punches: a later entry or an earlier exit at the time of a break isn't lateness, and a break not taken is overtime, since the time is journey (also within the tolerance). A day without punches is still the absence of the whole schedule.
- The break of the punches that crosses the agreed time is the nursing break up to its 30 minutes (a break agreed before the first entry of a night shift falls after midnight): the legal alerts and the night hours count it as worked, so it never passes for the break of the journey, and it doesn't keep a pre-assigned break from being taken.
- The table and the Espelho de Ponto show "Amamentação" with the minutes of the day.
- A `male` employee and one outside the journey control (art. 62) can't have a period, and a period with days in a closed hours bank period only changes its end, to a date after the closing.

## Paid breaks (#200)

- The short coffee and snack breaks a company grants beyond the law, worked time (TST, Súmula 118). Off by default and turned on per regime version by their longest duration (`paid_break_max`), up to `MAX_PAID_BREAK` (29), since a break of 30 minutes may be the meal break an agreement reduced (CLT art. 611-A, III).
- Every punched break up to that duration is a paid break (never a nursing one), the one past the agreed time included, so none is discounted: their minutes add to the worked time, the tolerance checks the punches joined across them, they count in the night hours and they don't keep a pre-assigned break from being taken.
- Unlike the nursing break, they stay breaks for the legal alerts, since granting them paid is more favorable than the law.
- The days before today with even punches warn of a paid break over the `max_paid_break` of the journey rules (`long-paid-break`) and, on a workday, of fewer paid breaks than the pairs of the schedule the punches overlap (`missing-paid-break`), unless the employee is exempt (`users.paid_break_exempt`, edited only in `/funcionarios`), since an exempt employee usually doesn't punch them.
- Their punches are the REP's, so the Espelho de Ponto and the AEJ list them as any other, and the table and the Espelho de Ponto show "Pausa remunerada" with the minutes of the day.

## Employees outside the journey control

- An `untracked` employee (CLT art. 62) has every day `untracked`: the pairs and nothing else, not even the night hours (art. 73 is in the chapter art. 62 excludes). See [employees](./employees.md#contract-types-162).
