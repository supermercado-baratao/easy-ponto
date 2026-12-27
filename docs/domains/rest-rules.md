# Rest rules, restrictions and the schedule report

Code: `src/models/rest-rule/`, `src/models/rest-restriction/`, `src/models/schedule-report/`, `/regras-de-folga`, `/relatorio-da-escala`, `src/app/utils/rest-rule.ts`.

## Rest rules

- A rule moves the days off of the shift patterns linked to it (one rule per pattern) into a window of the month (`window_start_day` to `window_end_day`, ending on the last day of a shorter month).
- `findRestMoves` (pure) goes through each employee's days in order: a day off of the schedule (not adjusted) outside the window moves, and so does one on a holiday, unless `holiday_rest` counts it as the rest (`always`, or `window` inside the window). A holiday the pattern's `compensated_holidays` covers is a day of the schedule like any other, for the move and for `no-holiday`.
- Two things of a rule never move, inside or outside the window, nor become pending items: the days off on its `kept_weekdays` (Sunday by default in a new rule, or a 5x2 would work it to rest during the week) and the ones of its excluded employees, who share a pattern with someone who moves. Both still count in the restrictions between employees and among the ones off on a day (#331).
- The target is a workday of the schedule in the window, not adjusted and not taken by another move, tried by the ordered distances (toward the window first, then the other side at the same distance). With `target_choice` `fewest-off`, the default in a new rule, the day with the fewest active employees off wins, and the order of the distances breaks a tie. It weighs less than the restrictions and the preferred constraints, and the moves are still made one at a time, by date, so it spreads the days off without finding the best distribution.
- The constraints (`same-month`, `blocked-weekdays`, `no-holiday`, `same-load`, the load of the usual workday of the link, and `no-consecutive`) are `required` (they filter the targets) or `preferred` with a position: the targets are ranked by the preferred ones met, the highest position first, so the lowest yields first in a conflict, and the ones the target breaks are returned.
- `no-consecutive` refuses a target next to another day off of the employee, except one on a kept weekday (a Monday after the Sunday is fine). A day off still to be moved counts, since it may stay without a target, and so does the holiday a moved day off leaves behind. At the edges of the month, the day before takes every saved adjustment and the day after only the manual ones: a month depends on the generated one before it, never on the one after.
- A workday the holiday turned off (`holidayOff`, #333) isn't a rest: it never moves, isn't a target and doesn't count for `no-consecutive`.
- A move becomes two adjustments of origin `rule`: `work` on the day off and `off` on the target, or `off` on both when the day off is a holiday, which keeps it off and marks it as handled.
- Generating works a month at a time: it computes from the manual adjustments only, deletes the `rule` adjustments of the month and saves the new ones in one transaction, skipping the days a manual adjustment holds. The preview computes the same without saving. A day off without a target saves nothing and stays a pending item.
- `restRuleModel.planMonths` runs the same computation a month at a time for the readers of the plan (the schedule report, the year view of the calendar, the pending items and the rest swaps): the base days hold only the manual adjustments and the days add the rule adjustments generating the month would save, so a move keeps its day off and its target, which the saved adjustments don't link.

## Restrictions between employees

- They apply to every active employee, under a rest rule or not: `together` (a set of employees with at most `max_off` off on the same day), `group` (at most `max_off` off among the members of a group and of the groups inside it, one limit per group) and `weekdays` (the weekdays an employee can't rest, one row per employee). Each one is `required` or `preferred`.
- A day off breaks a restriction by counting the others off that day (the `off` days of the schedule and the adjustments, never the justifications).
- A fixed day off of a link is a day off of the schedule (see [shift patterns](./shift-patterns.md#fixed-days-off-299)): a rule moves it, a restriction counts it and the schedule report counts it as a cycle rest. A fixed day off that becomes a workday takes the times of the pattern on that weekday.
- The moves go through the days off of every employee in a single pass by date (then the order of the list), updating who is off after each move: a required restriction filters the targets and the preferred ones rank them before the preferred constraints of the rule.
- A day off of the schedule that breaks a restriction isn't moved: the ones not adjusted, from today to the end of the next month, are listed by link in the "Escalas de ..." sheet of `/funcionarios`, and the `rest-restriction-break` pending item gathers every day off over a restriction into one item per restriction and date.

## Schedule report

- `/relatorio-da-escala` covers a period of up to 12 months (`?de=`, `?ate=`, `?limite=` and `?versao=gerencia` for the management summary), from the plan of `planMonths`. A month whose saved rule adjustments differ is out of date and shows as an attention point. The weekly rest breaks of each employee, by the regime (`findWeeklyRestBreaks`), are attention points too, so a rule that moves the rests out of their week shows what the regime refuses.
- Every table is computed from those days (`buildScheduleReport`, pure): the cycle rests are the days off of the base days not adjusted, and the balance is the load of the planned days minus the base ones, with no load on a holiday the pattern doesn't cover.
- The presence counts who works at the half of each hour (a shift past midnight counts in the next day), leaving the holidays out, except the ones a 12x36 covers: such a date enters the average with the employees whose pattern covers it, since everyone else is off. A group counts the members of its descendants.
- Printing hides the sidebar and the controls.
