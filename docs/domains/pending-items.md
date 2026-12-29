# Pending items

Code: `src/models/pending-item/`, `/pendencias` ("pendências" in the UI).

- They gather the cases of the whole app that fall out of the pattern. A new rule that produces exceptions adds a detector instead of a warning of its own.
- They are computed on each read from the current data, never saved, so a fixed case leaves the list by itself. Each type is a detector in `_utils/` (a pure function of the context), registered in `PENDING_ITEM_DETECTORS` with the fields of the context it reads. The order of the list is the order of the groups on the page.
- The calculation is the most expensive read of the app, so its data isn't read twice (#335): the fields made from the same data share one read, the sidebar's count and the page share one list per request, and dismissing an item loads only the fields of its type, which the start of its key names.
- The employees outside the journey control are left out of the context's users, so only the detectors that read every user or a list of their own (the unnamed user, the vacation deadline) reach them.

## Detectors

- The missing setup steps of the company (see [access](./access.md#companies)).
- The active employees without a schedule in effect today.
- The employees without a name in the AFD, the inactive ones included (see [synchronization](./synchronization.md#users-from-the-device)).
- The punches of the same employee at the same minute on more than one device, since the start of the odd punches (see [synchronization](./synchronization.md#devices-of-a-company-208)).
- The dismissed employees still on an active device (see [device](./device.md#device-commands-231)).
- The overdue synchronization and the pending swap of each active device (see [synchronization](./synchronization.md)).
- The contracts without their limit, and the schedules past the limits of the contract type or with a minor's night work (see [employees](./employees.md#contract-limits-163)).
- The patterns over the daily limit (the one of the regime or their own) and the active employees whose link passes the weekly one (with the fixed days off left out), from today to the end of the next month.
- The holidays in the same period whose shift day (with the adjustments) passes the `holiday_limit` of the regime in effect, except the ones a 12x36 covers. On a holiday off only who was scheduled for it has times, so only they can pass it.
- The alerts of the schedule agenda in its days (`SCHEDULE_AGENDA_DAYS`), one item per employee and alert with its days together, since a schedule repeats them (#334). A long journey no heavier than the heaviest day of the employee's pattern is left to the item of the pattern, so only an adjusted day or the sum of two patterns shows it.
- The alerts of the punches of the active employees in the `PUNCH_ALERT_DAYS` before today, whose link is "Ver", since the day was already worked.
- The extra minutes past the tolerance (#355), one item per employee and month instead of one per day, since it is the repetition that matters, from the employees with more days on. Only the current month and the one before, inside the open hours bank period: an older one can no longer be talked over with the employee. Dismissing it holds for the rest of the month, even with new days.
- The calculated days with odd punches of the active employees (#216), from the start of the open hours bank period (or the `PUNCH_ALERT_DAYS` without a closing) to the day before today, so none reaches the closing untreated.
- The holidays off the active employees worked on without being scheduled (#341), in the same days as the odd punches, whether the holiday took the workday or fell on their day off. It has a type of its own instead of the alerts of the punches, since it reaches back to the start of the bank period and can be resolved. "Resolver" opens "Escalar funcionários" for the holiday with all of them marked, except the dismissed ones, or the calendar when the day already has an adjustment, which the form leaves out. An employee without a schedule on the day is left out, since they can't be scheduled for it.
- The days off a rest rule moves that have no adjustment yet, and the days off that break a restriction between employees, from today to the end of the next month (see [rest rules](./rest-rules.md)).
- The weeks, months and runs of workdays below the rests of the regime and the employees without a Sunday off within its interval, in the same period, over the days of the rest rules' plan, so a day off counts on the day a rule moves it to (read back to the longest Sunday interval of the regime and the first day of the month).
- The absences of the current month a day off still to come may replace.
- The vacation deadlines, the outdated collective vacations and the collective vacation starts before a day off (see [vacations](./vacations.md)).
- The outdated terminations (see [hours bank](./hours-bank.md#terminations-142)).
- The pending employee requests (see [employee requests](./employee-requests.md)).
- The time sheet signatures still waiting and the disagreements (see [time sheet](./time-sheet.md#signature-229)).

## Page

- The groups start collapsed, with the total in the title, and one is expanded at a time, with 20 items a page. The pagination is by group, not of the whole list, so an important type never hides on the last page.
- The tab, the group and the page are in the URL, so they stay after dismissing an item, reloading and coming back from "Resolver". A page past the last one shows the last one, since dismissing the only item of a page leaves it empty.
- Only the items shown reach the browser: a real company may have thousands of them, each with its link and form.

## Dismissals

- An item has a stable key (its type, the employee and the date), and only the dismissals are saved (`pending_item_dismissals`, by company and key, with who dismissed it), so a case dismissed stays dismissed while it lasts and the others of its type stay open.
- The key of a schedule alert ends with the minutes of its worst day instead of a date, since its days change every day. Its dismissal also holds for the milder ones, so it only comes back once a day is worse, and a Saturday that alternates doesn't bring it back every other week. Restoring it removes every dismissal that holds for it.
- The company setup, the outdated termination (kept in the hours report instead) and the pending employee request can't be dismissed and only the editors see them, since only an editor clears them, so the viewer's count never holds what they can't clear.
- Dismissing and restoring is editing: the viewer sees the other items without the buttons, with "Ver" instead of "Resolver". The unnamed user's link is "Ver" even for an editor.
- The private layout passes the open count to the sidebar as a promise, read with `use()` inside `Suspense`, so no page waits for it.
