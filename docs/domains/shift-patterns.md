# Shift patterns, links and day adjustments

Code: `src/models/shift-pattern/`, `src/models/shift-assignment/`, `src/models/absence/`, `src/models/workload-calendar/`, `/escalas`, the "Escalas de ..." sheet of `/funcionarios`, `/calendario`, `/expedientes`.

## Patterns

- The company's shift patterns ("escalas" in the UI) give each employee the expected hours. A pattern has a name (unique per company whatever the case) and versions, each with a start date (unique per pattern), a cycle of 1 to 35 days and, per cycle day, up to 3 pairs or none (a day off), so the times change from a date without touching the past. A pattern keeps at least one version.
- A time before the previous one is past midnight and is saved above 1440 minutes, in the day the shift starts: a day crosses midnight at most once, lasts under 24 hours and ends before the next cycle day starts.
- The form fills each time once and marks the days it holds on, and `/escalas` shows the days with the same times together, with the load of each day (and of each week in a weekly pattern). "Duplicar escala" opens the form of a new pattern with the times followed today, without the end and the links.
- `SHIFT_PATTERN_TEMPLATES` (6x1, 5x2 and 12x36) only fill the form of a new pattern (picking one replaces every time, so a copy or a version, which start from saved times, don't offer them, #325): the template also sets the kind, and the form keeps showing which one was picked (#361). Easy Ponto never creates a pattern on its own, since each company builds its own (the report import is the exception, see [report import](./report-import.md#imported-schedules)).
- A pattern linked to an employee can't be removed, since the links are the employee's history.
- Each pattern in `/escalas` shows how many employees follow it today, the ones `/funcionarios` lists by default (the inactive ones left out), with a link to `/funcionarios?escala=<id>`.

### Weekly patterns (#299)

- A pattern is weekly (the default of a new one) or a cycle in days (`kind`), the same for every version. A weekly cycle has whole weeks (1 to 5, the A, B... of a Saturday that alternates) and starts on Monday, so its days are weekdays and the link only asks for the week the employee is in on the start. The model saves that as the cycle day of the start's weekday in the week, so `getCycleDay` and every reader of the days work the same for both kinds.
- The kind can't change while the pattern has links: they keep their cycle day, which a weekly pattern reads by the weekday, so their days off would move. The editor duplicates the pattern instead.
- A migration marked as weekly the patterns that already behaved as such (every version in whole weeks and every link starting on the cycle day of its weekday, like the ones of the report import), which keeps their days.

### Normal load and planned overtime (#300)

- A workday may have a normal load below its times (`normal_minutes`, `null` when it takes them all): the rest is planned overtime, such as the 40 minutes a day of a schedule of 08:40 with a load of 08:00. `TResolvedDay.normalMinutes` carries it (the pairs of a custom adjustment, which has no planned overtime; 0 on a day off), and every reader of the load takes it instead of the pairs: the expected hours and the absence of the journey, the contract and regime limits, the usual minutes of a day off that becomes work, the workload calendar, the rest rules and the schedule report. The conflict check, the holiday limit and the hours of the time sheet still read the pairs, since they are about the times.

### Month periods (#300)

- A version may have periods of the month (up to the days of the month minus one, so a period never takes it whole), each with a start and an end day, with their own times on the same days off. An end before the start runs into the next month (27 to 10), a day the month doesn't have becomes its last one, and two periods can't share a day of the month.
- A period needs times of its own, for every stage or only for one: without them its days follow the base times, so it is refused instead of saved with no effect (#325). A period saved before this rule stays, and the next edit of its version asks for the times.
- A period may have other dates in a specific month (`shift_pattern_period_months`), keyed by the month whose occurrence they replace: they start in that month or the one before, last under two months and can't meet another period.
- The times of the periods and the stages (`shift_pattern_variant_days`, by period, stage or both) live apart from `shift_pattern_version_days`, so every reader that only knows the base times still sees them. A variant has only the base workdays, all of them: the days off are the same. The most specific times hold: the period's of the stage, the period's, the stage's, then the base.
- The form sends the periods and the variants as JSON fields (`periods`, `variants`), validated by the model's `schema.ts`, and a new period starts from the base times.

### Monthly rotation (#300)

- A version may have 2 to 6 stages (A, B, C...) that advance one each month, together with the weekly rotation of the cycle. The link takes the stage of its start month (`rotation_stage`, A when missing).
- A mark (`shift_assignment_stages`, one per link and month, after the start month) keeps or changes the stage from a month, and the rotation moves on from the last mark at or before the month, so an employee keeps the same times for one more month without ending the link. "Trocar etapas" swaps the stages of two employees of the pattern in one action, and an optional last month gives each one back, the month after it, the stage the rotation would give them without the swap. Each mark goes to the activity log.
- A period that runs into the next month keeps the stage of the month its occurrence starts, so the times don't change in the middle of it.
- `/escalas` shows who among the active employees is in each stage this month and next, with a warning (not a block) for an empty stage, since a stage may stay empty on purpose for a while.
- The periods and the stages don't repeat with the cycle, so the conflict check of a version with them goes 2 years (`MONTHLY_CHECK_YEARS`) past the last event of the links instead of a common multiple of the cycles.

### End of a pattern (#293)

- A pattern may have an end ("Vigente até"), the same for every version: a version already ends the day before the next one, so an end per version would leave gaps between them. "Nova versão" is another thing: it changes the times from a date, and the employees stay on the pattern.
- The end can't be before the start of the last version, so a new version after the end is refused too: whoever continues the pattern moves or clears the end first.
- After the end no day follows the pattern: the link stops being in effect there, so the day is `unassigned` in the journey, the calendar, the agenda, the rest rules, the schedule report and the pending items, and the regime limit stops checking it.
- Saving the end closes on it, in the same transaction, the links that go past it, each with its event in the activity log, so the history and the employee's links show the right end. It is refused while a link starts after the end, which can't close on it: the editor removes that link first.
- Moving the end later or clearing it doesn't reopen the closed links: the editor reopens them in the employee's links. A link to a pattern with an end can't start after it or go past it.
- The report import only reuses a pattern without an end for the schedule of the report and the times of the punches, since their links may have none.

### 12x36 (#160)

- A pattern marked `monthly_compensation` (the 12x36 of CLT art. 59-A) has no daily limit of the regime and checks the weekly limit by the average of each calendar month (Decreto 13.173/2026, art. 3º).
- Its `compensated_holidays` (on by default, saved only with `monthly_compensation`) says its pay also covers the holidays (art. 59-A, parágrafo único): the holiday is calculated as a day of the schedule (see [journey](./journey.md#holidays)). It is an option, since some decisions still apply the double of TST, Súmula 444 when the agreement doesn't say so.
- The journey, the calendar, the schedule report, the rest rules and the `holiday-limit` pending item read it (#193, #194, #195). The vacation start still treats the day as a holiday, since art. 134, § 3º names the holiday, not the schedule (the accountant confirms it in #171). The rest checks read no holiday, only the kind of each day, so a covered holiday counts as a rest only when the 12x36 is off on it.

### Pre-assigned breaks (#164)

- A version with `pre_assigned_break` (off by default) counts the breaks of the schedule without punches (see [journey](./journey.md#pre-assigned-breaks-164-180)).

## Links

- Each employee is linked ("Vincular a uma escala") to the patterns with a start date, an optional end date, the cycle day the employee is in on the start date (the week, in a weekly pattern) and, with a monthly rotation, the stage of the start month, which is what gives each employee a different day off on the same pattern. Changing pattern ends the link instead of removing it, so the history stays.
- "Cadastrar escala", in the form of the link and in the employee's sheet while the company has no pattern, opens `/escalas` in another tab with the form of a new pattern open, so whoever doesn't find the pattern doesn't have to look for it nor lose what was typed in the link.

### Fixed days off (#299)

- A link may have fixed days off (`days_off`, weekdays, optional): the days the employee is off beyond the pattern's days off, so one pattern serves several employees with a day off of their own, even when Saturday has its own times. A link can't take every weekday.
- `resolveDay` treats a fixed day off as a day off of the pattern (`off`, also in `scheduledKind`), so the rest rules and restrictions, the calendar, `/expedientes`, the schedule report, the journey, the swap of an absence and the conflict check read it as one.
- A fixed day off that becomes a workday (an adjustment `work`, the move of a rest rule, the usual minutes of the day) takes the times of the pattern on that weekday, and another day off the most frequent workday (`getDayOffWorkday`).
- The weekly limit of the regime is checked by link, with the fixed days off left out (see [journey settings](./journey-settings.md#checks-over-the-schedules)).
- An employee may follow several patterns at once: the pairs of the patterns in effect on a day add up, so a link is refused (`ShiftConflictError`) when, on any day, they overlap, the day passes 3 pairs or a shift starts before the night shift of the day before ends (checked up to the dates after which the days repeat).
- The cycle day counts from the link's start date, modulo the cycle of the version in effect, so a change in the cycle length takes a new link.
- `resolveDay` turns the links, the versions and the adjustments into the day (`work` with the pairs, `off` or `unassigned`), with the pre-assigned breaks, the 12x36 flags and the usual minutes.
- The sheet also lists the days off of the schedule that break a rest restriction (see [rest rules](./rest-rules.md#restrictions-between-employees)).

### Linking many employees (#294)

- "Vincular funcionários", in each pattern of `/escalas` not yet ended, links several active employees at once, for the switch of a whole store between patterns: one start and one optional end for everyone, and a cycle day (or week), fixed days off and, with a monthly rotation, a stage for each one, since they give each employee a different day off and different times. The cycle days come from the version in effect on the start, and each one shows the days off of its first week, the fixed ones included (the weekdays in a 7-day cycle, the dates in another one, whose days off move each week).
- It only creates links: an employee's link is still edited in the "Escalas de ..." sheet.
- "Encerrar os vínculos em vigor" ends on the eve of the start every link of the employee in effect on it, of any pattern, so the switch doesn't run into the conflict between the patterns. A link that starts on the start or later has no eve to end on, so it stays and the conflict refuses the new link.
- The links are checked one by one with the ended links already applied, and a refused employee (a conflict, another company) keeps every link from being saved: the sheet lists who was refused and why. Otherwise the ended links and the new ones are saved in one transaction, each with its event in the activity log.

## Day adjustments

- An adjustment (`shift_adjustments`, one per employee and date) replaces the whole day: `off`, `custom` (its own pairs) or `work` (a swapped day off with the pairs of the most frequent workday of one of the links in effect). It is planning, not an hours bank deduction, which stays in the compensation justifications.
- Its origin: `manual` (saved by hand), `rule` (a rest rule generates it and only replaces its own, so a manual adjustment always wins), `absence` (the swap of an absence) and `request` (the rest swap an employee asked for, which the rules treat as manual).
- The `absence` and `request` adjustments come in pairs linked by `linked_date`, so removing one removes the other.

- The times of a day (`custom` or `work`) are refused when they start before the night shift of the day before ends, or end after the next day's shift starts, with the adjustments of those days counted (#322). The conflict check of the links reads the patterns only, so it never sees them.

### Adjusting many employees (#322)

- "Ajustar vários", in the month view of `/calendario`, saves the same adjustment of one day for several employees, such as a Sunday the company opens. The adjustment stays per employee, since each one follows their own schedule, and the day off in return, which usually falls on a different day for each one, is another adjustment.
- The preview shows who is left out and why: who already has an adjustment on the day that isn't from a rest rule (the batch never replaces what someone decided), and, for `work`, who has no pattern in effect, who already works that day (the adjustment would replace their times with the most frequent ones of the pattern) and who follows several patterns (the pattern is picked in the adjustment of one day). For `off`, who is already off.
- A conflict with a neighboring day refuses the whole batch, naming who has it, so the editor unchecks them on purpose.
- The save plans again, in case the days changed since the preview, and saves everyone in one transaction, each with an event in the activity log.

## Holidays off (#333)

- On a holiday with the `off` schedule (see [holidays](./holidays.md)), a workday of the pattern without an adjustment resolves to a day off marked `holidayOff`. A day off of the pattern stays the rest it already was, and the 12x36 whose pay covers the holidays keeps working.
- The mark exists because this day off isn't a weekly rest (Lei 605/1949, art. 1º gives both): the rest rules never move it nor keep a rest away from it, the restrictions of the days off don't count it, the schedule report leaves it out of the rests, and the weekly and Sunday rest checks read it as a workday. A reader of the days off has to check it.
- It keeps the usual minutes of the day, which the credited rest of a worked holiday takes.
- A `work` adjustment on it takes the times the pattern has on that very day, not the most frequent ones, which are only for a day without times of its own.
- The conflict check of the links ignores the holidays, since the patterns must fit together on any day.

## Using a day off

- An absence is swapped for a day off when the regime's absence treatment is `rest` ("Usar uma folga" in the day menu of `/registros-de-ponto`). The rest balance counts the days off of the month: due, given until today and the ones after today that a link can turn into a workday (never a holiday).
- The swap saves, in one transaction, `off` on the absence and `work` on the chosen day off, both of origin `absence`. An absence in a closed hours bank period can't be swapped.

## Calendar

- `/calendario` shows the month of each employee from the resolved shift days, with no load of its own: the summary of every employee (workdays, days off, holidays, adjustments and load) and, for the one picked (`?funcionario=`), the grid of the month, Sunday to Saturday.
- The grid gives each set of times a letter, with a legend, since the same times repeat on most days, and the summary shows the days off taken so far and warns of more than 6 days of work in a row (CLT, art. 67). With an employee picked, the list of the others gives way to a link back to it (#361).
- A holiday that follows the schedule keeps it in the cell but has no load, as in the journey, unless the 12x36 of the day covers it ("Feriado compensado", `FC` in the year view). An optional holiday is only marked, with the load of the schedule.
- An editor adjusts a day in the grid: follow the schedule, work, day off or another load. The day of an approved rest swap shows its note ("Troca de folga").
- The year view (`?ano=`) reads the plan of the rest rules, like the schedule report, since the saved adjustments don't link a day off to the day it moved to, so it only covers the active employees: each month's workdays, days off, the load of the schedule with the manual adjustments, the load with the moves of the rest rules and their difference, the 12 months as small grids and the moved days off. Without `?funcionario=`, it shows the year of every employee of the filters, each printed on its own page.
- The print button, the printed table container and the balance format are shared with `/relatorio-da-escala`.

## Schedule agenda

- A pattern may have a daily limit of its own, in place of the regime's (see [journey settings](./journey-settings.md)). The one compensated in the month never has it.
- `/expedientes` shows each employee's shift days from today to 6 days later (the adjusted ones marked), with the patterns in effect today, the lunch and journey of each day and the alerts by the limits of the company's journey rules: the longest lunch, the longest stretch without a break and the legal limits, plus the daily limit of the regime in effect on the day (or of the pattern) and the contract limits. The daily limit is compared with the normal load, without the planned overtime, and the overtime is the whole journey past it (#334). A 12x36 day has no daily limit, so neither alert.
- The rest between journeys of a day takes the pairs of the day before, so the agenda reads the day before the first one and leaves it out.
- The time filter matches the first entry or the last exit of any of those days.
