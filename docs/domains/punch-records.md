# Punch records

Code: `src/models/punch-record/`, `src/models/punch-reason/`, `/registros-de-ponto`, `/motivos-de-batida`, `blocks/punch-records-table.tsx`, `blocks/day-actions/`, `blocks/punch-reason-form/`.

## Identity

- `punch_records` references the employee by `user_id`, since a company that swapped clocks has punches read by the PIS and by the CPF (#340). `punch_records.pis` only stays for the previous version during the deploy: new punches don't write it, and a later release fills in `user_id` again, makes it required and drops `pis`. Every punch record query takes the `companyId`.
- The NSR restarts on each device, so it is unique per device (`punch_records.device_id`, see [synchronization](./synchronization.md#devices-of-a-company-208)).

## Origins and treatments

- A punch is `device`, read from the AFD, or `included`, with the `reason` (up to `REASON_MAX_LENGTH`, 150, the size of the AEJ).
- A device punch is never changed or removed, since it is the record of the REP: it is disregarded (`disregarded_at`, `disregard_reason`) or restored. An included one is never disregarded: it is edited or removed instead.
- "Tratar batidas", in the day menu of `/registros-de-ponto`, does the five treatments. The punches of a closed hours bank period can't be treated (`PunchRecordClosedError`).
- A disregarded punch leaves the journey but is kept on the date it was punched, so the punch records table shows it in a "Desconsideradas" column and the documents list it.
- Two active punches of an employee never share a minute.
- The Espelho de Ponto and the AEJ keep the punches of the REP apart from the treated ones (Portaria 671, art. 84, V, #143).

## Punch reasons

- The reason is picked from the company's punch reasons (`/motivos-de-batida`), each with a name (unique per company whatever the case), an optional description and the treatments it allows (`inclusion`, `disregard`, at least one). A company is created with `DEFAULT_PUNCH_REASONS`, editable and removable. No default reason may read as disregarding a true punch to shorten the journey: the disregard ones cover a punch the employee didn't mean as work (a duplicate, a test, a punch on a day off or after the journey, or a punch the device gave to another employee). The defaults added later reach the companies created before them by a data migration that skips a reason of the same name, whatever the case (#290). A failure of the clock has a single default, "Problema no relógio de ponto": whoever corrects the punch often doesn't know the cause, and a company that wants the specific ones adds them (#361). The form warns, without blocking, of a reason with a similar name.
- The punch keeps the reason's text, not a link to it, since the AEJ records the reason given when the punch was treated: editing or removing a reason changes no punch, and the form shows the saved text of a punch treated before the list had it.
- The punches of a report import are `included`, with the reason resolved for the report's motive (see [report import](./report-import.md)), or with the one the editor chose for a possible clock failure ([punches to check](./report-import.md#punches-to-check-343)).

## History (#197)

- Each treatment saves an event in the same transaction (`punch_record_events`): the action, the source (`manual`, `import` or `request`, for the punch an approved employee request includes), the time and the reason after it and the ones it replaced, the member (`actor_id`, set to null when the account is removed, and `actor_name`, a copy, since the member may leave the company) and the time of the event.
- An import that gives a punch another reason than the report's keeps the report's as the one replaced, even in the event that includes the punch (#343).
- The member comes from the session, never from the client.
- `punch_record_id` has no foreign key, so a removed punch keeps its events; the discard of the employee (#170) removes them through the employee.
- Each event belongs to the day of its punch (a removed one, the date of its time when removed), and `/registros-de-ponto` shows them, only to an editor, in the "Histórico" of "Tratar batidas", without the actor's account.
- The punches treated before #197 have no events, and the seeding helpers of the tests save none.
- The punches have this history of their own, so they stay out of the [activity log](./audit-log.md).

## Grouping by day

- A punch after midnight may belong to the day before (`groupByDay`), never to the next one: the punches of the next day before the cutoff move back. The cutoff is the midpoint between the end of the day (the last exit of the schedule, past 24:00 in a night shift, or the last punch of an open pair) and the first entry of the next day's schedule (24:00 when it has none).
- An open pair is only closed within the company's longest stretch without a break (`maxContinuousWork`), so a forgotten exit doesn't take the next day's first punch.
- The minutes of a day count from its midnight, so a next-day punch is past 1440, like the schedule, and a period is read with the punches and the shift days of the day before and after it. The punch records table marks a next-day punch with `+1`.

## The punch records table

- The punches of a day share one column and, for an editor, open "Tratar batidas", so the table fits a narrow window, and a column without a value in the period is left out (#361). A day without a schedule is counted once, in a notice above the table.
- The days to come show the plan of the schedule (the times, the day off or the holiday), so an employee finds the days off to swap in `/meu-ponto`.
- `/registros-de-ponto` and `/meu-ponto` render the same table. The marks of the schedule that aren't punches are shown with their own sign: `†` for a pre-assigned break, `‡` for a day worked by the schedule under the records by exception (see [journey](./journey.md)).
- `/registros-de-ponto` shows the legal alerts in an "Alertas" column by passing `alertLimits`; `/meu-ponto` doesn't, since the alerts are for the company.
- The day menu (`blocks/day-actions/`) is shared by `/registros-de-ponto` and `/ponto-diario`, so its ids and justification targets take the employee, since `/ponto-diario` lists the same date of several.
- Bulk punch inclusion is out on purpose: an included punch carries a reason and goes to the AEJ, and a wrong bulk one is hard to undo.
