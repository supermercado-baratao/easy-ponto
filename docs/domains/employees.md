# Employees

Code: `src/models/user/`, `src/models/contract-limit/`, `src/models/user-group/`, `src/models/job-function/`, `src/models/employee-list/`, `src/models/record-retention/`, `/funcionarios`, `/grupos`, `/funcoes`, `blocks/users-filter.tsx`. Guide: `guias/guarda-dos-registros.md`.

## Registration

- The employees come from the device (see [synchronization](./synchronization.md#users-from-the-device)) and are also registered in Easy Ponto ("Cadastrar funcionário": the name, the PIS, the CPF, the device's registration, the admission and the payroll number), to be sent to the device (see [device](./device.md#device-commands-231)).
- The edit form changes the name, the PIS, the CPF and the registration too (left out of `userModel.update`, they keep the saved values). The synchronization still overwrites them with the device's until the employee is sent, except for someone on several devices (see [synchronization](./synchronization.md#users-from-the-device)).
- An employee needs the PIS or the CPF, whichever their clocks identify by (#340). Each one is unique per company. Both are checked (`isPIS`, `isCPF`) only when they change, since the device may hold wrong ones.
- A saved PIS only changes while the employee is off every active device and has no punch or punch event, since the AFD records it. The CPF doesn't change while the employee is on an active clock that identifies by it.
- `/funcionarios` shows on which clocks each employee is and sends or removes them on one clock or on all of them (see [device](./device.md#device-commands-231)).
- The name keeps the 52 characters of the AFD's employee record (`DEVICE_USER_NAME_MAX_LENGTH`), and the registration up to 15 digits, `0` without one, as the device keeps it.
- An employee with a valid CPF gets their account when saved (see [access](./access.md#employee-accounts)).
- `status`, `sex`, `contract_type` and the fields of the contract are edited only in `/funcionarios`; the synchronization never overwrites them.

## Status

- `registered`, `probation`, `on-leave` or `dismissed`. Vacation and compensation are justifications, not statuses. The list hides the inactive statuses (`INACTIVE_USER_STATUSES`, today only `dismissed`) unless the filter asks for them.
- The optional `sex` (`female` or `male`) only gives the women's Sunday rest interval of the regime and the nursing breaks.

## Dismissal (#161)

- Dismissing asks for the dismissal date and reason (`without-cause`, `resignation`, `with-cause`, `mutual-agreement`, CLT art. 484-A, and `fixed-term-end`) and closes the hours bank on the date (see [hours bank](./hours-bank.md#terminations-142)).
- A vacation after a dismissal would belong to no contract, so dismissing, moving a previous dismissal earlier and undoing a readmission are refused while one is planned after the date.

## Readmission (#182)

- A dismissed employee with a date is readmitted in the "Vínculos de ..." sheet, never by changing the status, which still fixes a dismissal saved by mistake and removes its termination.
- The readmission must come after the dismissal, by today and outside a closed hours bank period. It saves the current contract in `user_employments` (the admission, the dismissal and its reason, one row per previous contract), while `users` takes the new admission, `registered` and no dismissal, in one transaction.
- The termination of the previous contract stays, since it was paid: the current one is the termination after the last previous dismissal, the only one a status change redoes or removes, and the admission of the current contract must stay after that dismissal.
- The bank of a contract after another one starts on its admission: the days and the adjustments before it and the balance of a closing that ended before it are left out, and the start of its termination never goes back past it.
- A period holding the dismissal and the readmission has two rows of the employee, the termination of the previous contract and the new one, so the balances and the termination actions are keyed by the employee and the termination's end date.
- A previous contract is edited in the same sheet (its termination recalculated while it is open, and its dismissal and reason fixed once it is closed). Only the last readmission is undone, while the current contract has no dismissal and no closing ends on or after its admission.
- The days between contracts are never under contract. The vacations across a readmission are in [vacations](./vacations.md#readmission).

## Contract types (#162)

- `full-time`, `part-time`, `apprentice`, `intern` or `untracked`, created as `full-time`, with no history: a change applies to every open period, and the closed ones keep their saved values. The Espelho de Ponto and the accounting report show it.
- `untracked` is the employee outside the journey control (CLT art. 62), with the inciso in `untracked_reason` (`external`, `management`, `telework`), required and saved only for that type. Their punches are kept, but every day is `untracked` (see [journey](./journey.md#employees-outside-the-journey-control)), the hours bank and its termination leave them out, and only the pending items that read every user (the unnamed user, the vacation deadline) reach them. A schedule linked to them is only planning, and they can't have nursing or standby periods.

## Contract limits (#163)

- The employee holds the variant of the contract (`part-time`: `without-overtime`, up to 30 hours a week, or `with-overtime`, up to 26 with 6 of overtime, CLT art. 58-A; `apprentice`: `six-hours` or `eight-hours` a day, art. 432; `intern`: 20, 30 or 40 hours a week, Lei 11.788/2008, art. 10), the weekly hours of the part-time contract and the optional birth date. The variant and the weekly hours are required for those types and saved only for them.
- A contract saved before #163 has none, so its limits aren't checked, a part-time one keeps the calculation of the others and the `incomplete-contract` pending item asks for it.
- The part-time overtime is what passes the weekly hours of the contract: each Monday to Sunday week of the schedule (the holidays included) is checked, and the minutes past them leave the expected hours and become overtime even though the schedule has them, at the company's bands or at 50% without bands.
- The alerts warn, they never block: the daily and weekly limits, the overtime the contract doesn't allow, and for a minor the night work from 22:00 to 05:00 whatever the regime, any overtime and the missing 15 minutes before it, a break only warned of and never paid, since art. 413 refers to the revoked art. 384. They go to the punches' alerts, and the schedule's to `/expedientes` and the `contract-limit` pending item (one per employee and limit, until the end of the next month).
- The weekly checks need the whole week, so a period is calculated from its Monday.
- The theoretical lessons of an apprentice aren't punched, so they aren't counted.

## Groups

- The company's sectors, the sections inside them and any other group (e.g. who also covers the cashier), apart from the free-text `department` of the Secullum. A name is unique per company whatever the case, since the filters and the URL name it.
- A group may sit inside another one, never inside itself or one of its descendants, and a group with groups inside it can't be removed. An employee belongs to any number of groups, and filtering by a group includes the employees of its descendants.
- A group with a collective vacation or a rest restriction can't be removed.

## Payroll position and functions

- The payroll position (`users.position`, "Cargo na folha") is read from the payroll or the Secullum report, and every legal document shows it, never the other functions.
- The functions (`/funcoes`) are the company's catalog, each with a name (unique per company whatever the case) and a level (1 to 99, higher is higher in the hierarchy). An employee may hold other functions, each active or not, and the payroll position has its own active flag.
- The payroll position takes the level of the function with its name, so a link to that function is never saved; the main function is the active one of the highest level. A function given to an employee can't be removed. "Cadastrar os cargos da folha" creates, at level 1, the functions missing for the payroll positions.
- They organize the work, not the payroll.

## Filters

- `blocks/users-filter.tsx` filters by name, payroll position, function (the active ones, the payroll position included), group, status and contract type, by name in the URL (`?grupo=`, `?funcao=`, `?contrato=`, ...). It is used by `/funcionarios`, `/expedientes`, `/calendario` and the reports, and, without the URL, by the sheets that pick employees (`src/app/utils/sheet-users.ts`): "Justificar vários" and "Vincular funcionários" of `/escalas`, which lists only the active employees and so leaves the status out.
- `/funcionarios` also filters by pattern (`?escala=<id>`, the id since a pattern may be renamed): the employees with a link to it in effect today, the same ones `/escalas` counts and links to (see [shift patterns](./shift-patterns.md#end-of-a-pattern-293)). The spreadsheet and the print follow it too. It stays out of the shared filter, since the other pages pick the employees for a period, not for today.
- In "Justificar vários" it filters on the client without the URL (see [justifications](./justifications.md#bulk-justification-221)).

## Employee list (#222)

- `/funcionarios` prints and downloads (`.xlsx`), with its filters, the registration data of each employee: the payroll number, the name, the CPF, the PIS, the payroll position, the other active functions, the groups by their path, the department, the status, the contract type, the admission, the dismissal and its reason and the patterns of the links in effect today. The page and the download read the same columns (`EMPLOYEE_LIST_COLUMNS`).
- The screen table holds the editing menus and leaves the documents out, so it is hidden on print and a print-only table takes its place on paper.
- A viewer downloads it too, and since it holds personal data (LGPD), the button asks for a confirmation first. The dialog's button submits the same form through its `form` attribute, so before hydration the form still downloads without it.

## Record retention (#170)

- The records of an employee are kept for `RECORD_RETENTION_YEARS` (5) after the end of the contract: the later of the dismissal date and the last punch, the disregarded ones included, so a former employee from the AFD, who has no date, counts from the last punch. A claim may be filed up to 2 years after the contract and reaches the 5 years before it (CF/88, art. 7º, XXIX); the accountant still confirms the period (#171).
- Nothing else removes an employee: only the discard does, for a `dismissed` one past the period, from the trash button of `/funcionarios`, which first downloads a ZIP with the Espelho de Ponto of each calendar year of the history (every contract included). The status cell shows the end of the period of every dismissed employee.
- The discard deletes the `users` row in one transaction (the cascade takes everything of the employee, their rows in closed hours bank periods and their activity log events included), the pending item dismissals whose key holds the id, the membership and, without another one, the account.
- The AFD on the device keeps the punches, so the discard saves the PIS and the CPF with the highest NSR of each device (`record_discards`), and the synchronization skips the punches of those documents up to it, so they don't come back as a former employee, while a readmission with the same document brings its new ones. A discarded employee still registered on the device is created again by the synchronization, without the history.
