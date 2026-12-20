# Shift patterns, links and day adjustments

Code: `src/models/shift-pattern/`, `src/models/shift-assignment/`, `src/models/absence/`, `src/models/workload-calendar/`, `/escalas`, the "Escalas de ..." sheet of `/funcionarios`, `/calendario`, `/expedientes`.

## Patterns

- The company's shift patterns ("escalas" in the UI) give each employee the expected hours. A pattern has a name (unique per company whatever the case) and versions, each with a start date (unique per pattern), a cycle of 1 to 35 days and, per cycle day, up to 3 pairs or none (a day off), so the times change from a date without touching the past. A pattern keeps at least one version.
- A time before the previous one is past midnight and is saved above 1440 minutes, in the day the shift starts: a day crosses midnight at most once, lasts under 24 hours and ends before the next cycle day starts.
- The form fills each time once and marks the days it holds on, and `/escalas` shows the days with the same times together, with the load of each day (and of each week in a weekly pattern). "Duplicar escala" opens the form of a new pattern with the times followed today, without the end and the links.
- `SHIFT_PATTERN_TEMPLATES` (6x1, 5x2 and 12x36) only fill the form: Easy Ponto never creates a pattern on its own, since each company builds its own (the report import is the exception, see [report import](./report-import.md#imported-schedules)).
- A pattern linked to an employee can't be removed, since the links are the employee's history.
- Each pattern in `/escalas` shows how many employees follow it today, the ones `/funcionarios` lists by default (the inactive ones left out), with a link to `/funcionarios?escala=<id>`.

### Weekly patterns (#299)

- A pattern is weekly (the default of a new one) or a cycle in days (`kind`), the same for every version. A weekly cycle has whole weeks (1 to 5, the A, B... of a Saturday that alternates) and starts on Monday, so its days are weekdays and the link only asks for the week the employee is in on the start. The model saves that as the cycle day of the start's weekday in the week, so `getCycleDay` and every reader of the days work the same for both kinds.
- The kind can't change while the pattern has links: they keep their cycle day, which a weekly pattern reads by the weekday, so their days off would move. The editor duplicates the pattern instead.
- A migration marked as weekly the patterns that already behaved as such (every version in whole weeks and every link starting on the cycle day of its weekday, like the ones of the report import), which keeps their days.

### End of a pattern (#293)

- A pattern may have an end ("Vigente até"), the same for every version: a version already ends the day before the next one, so an end per version would leave gaps between them. "Nova versão" is another thing: it changes the times from a date, and the employees stay on the pattern.
- The end can't be before the start of the last version, so a new version after the end is refused too: whoever continues the pattern moves or clears the end first.
- After the end no day follows the pattern: the link stops being in effect there, so the day is `unassigned` in the journey, the calendar, the agenda, the rest rules, the schedule report and the pending items, and the regime limit stops checking it.
- Saving the end closes on it, in the same transaction, the links that go past it, each with its event in the activity log, so the history and the employee's links show the right end. It is refused while a link starts after the end, which can't close on it: the editor removes that link first.
- Moving the end later or clearing it doesn't reopen the closed links: the editor reopens them in the employee's links. A link to a pattern with an end can't start after it or go past it.
- The report import only reuses a pattern without an end, since its links have none.

### 12x36 (#160)

- A pattern marked `monthly_compensation` (the 12x36 of CLT art. 59-A) has no daily limit of the regime and checks the weekly limit by the average of each calendar month (Decreto 13.173/2026, art. 3º).
- Its `compensated_holidays` (on by default, saved only with `monthly_compensation`) says its pay also covers the holidays (art. 59-A, parágrafo único): the holiday is calculated as a day of the schedule (see [journey](./journey.md#holidays)). It is an option, since some decisions still apply the double of TST, Súmula 444 when the agreement doesn't say so.
- The journey, the calendar, the schedule report, the rest rules and the `holiday-limit` pending item read it (#193, #194, #195). The vacation start still treats the day as a holiday, since art. 134, § 3º names the holiday, not the schedule (the accountant confirms it in #171). The rest checks read no holiday, only the kind of each day, so a covered holiday counts as a rest only when the 12x36 is off on it.

### Pre-assigned breaks (#164)

- A version with `pre_assigned_break` (off by default) counts the breaks of the schedule without punches (see [journey](./journey.md#pre-assigned-breaks-164-180)).

## Links

- Each employee is linked ("Vincular a uma escala") to the patterns with a start date, an optional end date and the cycle day the employee is in on the start date (the week, in a weekly pattern), which is what gives each employee a different day off on the same pattern. Changing pattern ends the link instead of removing it, so the history stays.
- "Cadastrar escala", in the form of the link, opens `/escalas?nova=1` with the form of a new pattern open, so whoever doesn't find the pattern doesn't have to look for it.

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

- "Vincular funcionários", in each pattern of `/escalas` not yet ended, links several active employees at once, for the switch of a whole store between patterns: one start and one optional end for everyone, and a cycle day (or week) and fixed days off for each one, since they give each employee a different day off. The cycle days come from the version in effect on the start, and each one shows the days off of its first week, the fixed ones included (the weekdays in a 7-day cycle, the dates in another one, whose days off move each week).
- It only creates links: an employee's link is still edited in the "Escalas de ..." sheet.
- "Encerrar os vínculos em vigor" ends on the eve of the start every link of the employee in effect on it, of any pattern, so the switch doesn't run into the conflict between the patterns. A link that starts on the start or later has no eve to end on, so it stays and the conflict refuses the new link.
- The links are checked one by one with the ended links already applied, and a refused employee (a conflict, another company) keeps every link from being saved: the sheet lists who was refused and why. Otherwise the ended links and the new ones are saved in one transaction, each with its event in the activity log.

## Day adjustments

- An adjustment (`shift_adjustments`, one per employee and date) replaces the whole day: `off`, `custom` (its own pairs) or `work` (a swapped day off with the pairs of the most frequent workday of one of the links in effect). It is planning, not an hours bank deduction, which stays in the compensation justifications.
- Its origin: `manual` (saved by hand), `rule` (a rest rule generates it and only replaces its own, so a manual adjustment always wins), `absence` (the swap of an absence) and `request` (the rest swap an employee asked for, which the rules treat as manual).
- The `absence` and `request` adjustments come in pairs linked by `linked_date`, so removing one removes the other.

## Using a day off

- An absence is swapped for a day off when the regime's absence treatment is `rest` ("Usar uma folga" in the day menu of `/registros-de-ponto`). The rest balance counts the days off of the month: due, given until today and the ones after today that a link can turn into a workday (never a holiday).
- The swap saves, in one transaction, `off` on the absence and `work` on the chosen day off, both of origin `absence`. An absence in a closed hours bank period can't be swapped.

## Calendar

- `/calendario` shows the month of each employee from the resolved shift days, with no load of its own: the summary of every employee (workdays, days off, holidays, adjustments and load) and, for the one picked (`?funcionario=`), the grid of the month, Sunday to Saturday.
- A holiday keeps the schedule of the day in the cell but has no load, as in the journey, unless the 12x36 of the day covers it ("Feriado compensado", `FC` in the year view). An optional holiday is only marked, with the load of the schedule.
- An editor adjusts a day in the grid: follow the schedule, work, day off or another load. The day of an approved rest swap shows its note ("Troca de folga").
- The year view (`?ano=`) reads the plan of the rest rules, like the schedule report, since the saved adjustments don't link a day off to the day it moved to, so it only covers the active employees: each month's workdays, days off, the load of the schedule with the manual adjustments, the load with the moves of the rest rules and their difference, the 12 months as small grids and the moved days off. Without `?funcionario=`, it shows the year of every employee of the filters, each printed on its own page.
- The print button, the printed table container and the balance format are shared with `/relatorio-da-escala`.

## Schedule agenda

- `/expedientes` shows each employee's shift days from today to 6 days later (the adjusted ones marked), with the patterns in effect today, the lunch and journey of each day and the alerts by the limits of the company's journey rules: the longest lunch, the longest journey, the longest stretch without a break and the legal limits, where the overtime is the journey past the longest daily journey, plus the contract limits.
- The rest between journeys of a day takes the pairs of the day before, so the agenda reads the day before the first one and leaves it out.
- The time filter matches the first entry or the last exit of any of those days.
