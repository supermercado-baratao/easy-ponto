# Hours bank

Code: `src/models/hours-bank/`, `src/models/salary-absence/`, `/relatorio-de-horas`, `blocks/day-actions/salary-absence/`, `blocks/time-sheet-pdf/bank-statement-document.tsx`.

Easy Ponto delivers the hours to pay and the discounts, and the accountant computes the payroll effects.

## Balance

- The hours report sums the calculated days by employee: balance = previous + banked overtime + holiday days off + adjustments − absences − lateness − early leaves − compensation − paid hours − expired hours − hours over the ceiling + hours under the floor.
- `runBankLedger` (pure) goes through the days in order: the regime version in effect on each day says whether each percentage is paid or banked, and at which ratio (see [journey settings](./journey-settings.md#overtime-and-the-hours-bank)).
- The banked hours become lots by the day they were made, the oldest ones are compensated first, and a negative balance is a debt the new hours pay before becoming lots.
- A `pay` holiday goes to `payable` whatever the overtime destination, and the day off of a `rest` holiday becomes a lot of 100% at ratio 1, so an expired one is paid in double.
- A lot past the deadline of the regime in effect on its day leaves the balance and is paid at its percentage, at the amount before the ratio.
- With a ceiling or a floor (#224, in minutes, the floor as a positive number): after each day, the balance past the ceiling of the regime in effect leaves the newest lots and goes to `payable` the same way (`overCeiling`), and the debt past the floor leaves the balance as a salary discount in hours (`underFloor`), apart from the absences discounted from the salary and without losing the weekly rest.
- The report shows the hours to pay by percentage (`payable`: the paid, the balance hours paid case by case, the expired and the over the ceiling ones) and the balance made before `BANK_TRANSITION_DATE` (16/12/2026), which keeps the rules of the agreement that created the bank (Portaria MTE 2.041/2026).
- The suppressed break, the suppressed rest, the night hours (by percentage) and the on-call and standby hours are kept apart, outside the balance, for the accountant.
- The employees outside the journey control are left out, so they have no termination and never reach the accounting report.

## Report screen (#302)

- The columns only change the screen: the bank statement, the accounting report and the payroll export stay complete.
- By default only the employee, the balance and the columns with a value in the period show, since most are empty. The "Colunas" menu shows or hides each one, and the browser keeps the choice per company, holding only the columns the user touched, so the others keep following the default. A column the user hid that has values in the period raises a warning, so a discount or a payment doesn't go unnoticed.
- "Saldo anterior" shows only after a closing other than the start of the bank, since until then it is always zero, and explains which closing it comes from. Each column explains itself in a popover on its header, which also opens on hover.
- The termination and the lost holidays are summarized in the row (a button and a count) and open their detail apart, so every row keeps one line.
- Starting the bank and closing or reopening a period keep the button pending until the page shows the change, and only then show the message: the actions don't refresh the page themselves when the dialog navigates to it, so the report is calculated once.

## Case by case (#286)

The regime decides for every day, and the editor may still choose another destination for one case, without changing the regime:

- **Paying balance hours** ("Pagar horas do saldo" in the row menu of `/relatorio-de-horas`, `hours_bank_payments`): the editor gives the date and the minutes of the bank to pay. On that date, after the day's movements and before the ceiling, they leave the oldest lots, the next ones to expire, and go to `payable` at the percentage of each lot and the amount before the ratio, like the expired ones, so they reach the accounting report, the payroll export and the bank statement ("Pagas") with no change of their own. The row keeps the minutes of the bank apart (`paid`), and the AEJ lists them as a debit of the day.
- The payment is refused over the positive balance of its date, which comes from the open period: without a closing or the start of the bank, the report's period is any the editor picks and the balance before it unknown, so a payment needs one (`HoursBankPaymentNotStartedError`). It is also refused after today, from the dismissal date (the termination pays the balance) and for an employee outside the journey control. A later change of the data that leaves fewer hours on the date pays only the ones left. It can be edited and removed, except in a closed period.
- **Discounting an absence from the salary** ("Descontar do salário" in the day menu, `salary_absences`, one per employee and date): only for an absence the regime sends to the bank, the `rest` treatment's `bank` fallback included. The day becomes an absence discounted from the salary (`salaryDiscounted`), with the weekly rest and the holidays of its week (see below), and no day off may replace it any more. It has no effect once the day stops being an absence, and it is undone ("Desfazer o desconto do salário") or refused in a closed period like the other treatments.

## Absences and the weekly rest

- An absence (a workday without punches) goes where the absence treatment of the regime in effect on its day says. `rest` only applies once the editor uses a day off (see [shift patterns](./shift-patterns.md#using-a-day-off)), so an absence still on the journey follows the fallback, and `canUseRest` marks the ones a day off may still replace.
- An absence discounted from the salary leaves the debit: the row keeps it apart (`salaryAbsence`, with its days) with the Monday to Sunday weeks that lose the paid rest (Lei 605/1949, art. 6º) and the dates of the holidays of those weeks, whose pay the same article takes, leaving out a holiday a 12x36 covers (#225).
- The time of a justification type with the `salary` effect (#290), such as a suspension or an unpaid leave, leaves the hours due like an excused one and is added to the absences discounted from the salary (a day counted only when the types cover its whole schedule), so it reaches the hours report, the accounting report and the payroll export with them. It doesn't take the weekly rest or the holidays, which the law ties to the unjustified absence: the accountant confirms whether a suspension does (#171). It isn't an unjustified absence for the vacation either (CLT art. 130), and the time sheet and `/meu-ponto`, whose "Faltas" are absences, show it only by the label of the justification.
- With `absence-and-lateness`, the lateness and the early leave of a day (past the tolerance and not excused) also take the rest of its week, whatever their destination. Easy Ponto only points out the weeks and the holidays, and the payroll computes the discount.

## Start of the bank (#144)

- The bank starts on a date the editor picks ("Iniciar o banco de horas"), with every balance at zero: the company zeroes it when its rules change, such as the start of a new schedule, and the days before it are left out.
- It is saved as a closing with `initial: true` and no balances, ending the day before the start, so the next period, the closed dates and the start of a termination follow it like any other closing. It is accepted only while the company has no closing, may be on a later date than today (the first period then opens on it), and discarding it is reopening that closing.
- There is no balance imported from another system (see [report import](./report-import.md)).

## Closings

- Closing a period saves each employee's balance (`hours_bank_balances`: the overtime by percentage, the banked, holiday rest, paid, expired, over the ceiling, under the floor and payable totals, the night hours, the on-call and standby hours, the remaining lots and the calendar months), which becomes the previous balance of the next period.
- A closed period shows the saved values instead of recalculating, the next one must start the day after it, only the last closing can be reopened, and the adjustments dated inside a closed period can't change.
- The treatments of a day that the hours bank already counted are refused inside a closed period, each domain with its own error: the punches, the bulk justification, the schedule acceptance, the absence by exception, the absence discounted from the salary, the ungranted break, the swap of an absence, the nursing and standby periods and the employee requests.
- A period with days of odd punches is closed anyway: the closing shows them as a warning without blocking, since the editor may know the day is right. The pending items point them out before the closing (#216).
- A period can't be closed while a termination is outdated.

## Terminations (#142)

- Dismissing an employee closes their bank on the dismissal date, apart from the company's closings, since the termination is paid before the period closes. The status and the termination (`hours_bank_terminations`, one per contract) are saved in one transaction.
- The termination runs from the day after the company's last closing (or the employee's first punch, since the days before the device data would be absences, or their first day under the records by exception) to the dismissal date, which must come after that closing and by today.
- The settlement pays the lots left as overtime at their percentage, at the amount before the ratio (CLT art. 59, § 3º), and applies to a negative balance the treatment the regime in effect on the dismissal date gives the dismissal reason (`waive` or `discount`, since the law says nothing of it and the agreements usually discount it only when the employee leaves or is dismissed for cause).
- It keeps the balance before the settlement (`final_balance`), the minutes to discount and the dismissal reason, which the hours report and the accounting report show. An employee dismissed before #161 keeps no reason while the date stays, and the balance is then waived, since nothing justifies discounting it; changing the date asks for one.
- The report shows a terminated employee's saved values in the period holding the dismissal date, the company's closing copies them and the later periods leave the employee out.
- On each read, the terminations of the open periods are recalculated and compared by a hash of their values: one that differs is `outdated` until the editor recalculates it or keeps the saved one (which saves the hash of the recalculation in `kept_hash`, so the same difference isn't warned again). The hours report and the `outdated-termination` pending item warn. The on-call and standby hours enter the hash only when there are any, so the ones kept before #168 still match.
- A termination in a closed period can't change. Leaving the `dismissed` status or changing the date or the reason redoes or removes it. The former employees saved from the AFD are dismissed without a date, so they have no termination.
- After a readmission, see [employees](./employees.md#readmission-182): each contract has its own termination and its own bank.

## Bank statement (#219)

- The document the employee signs to agree with the balance. The ledger also returns the calendar months of the period, cut at its limits, each with the previous balance, the credit (the banked overtime at the ratio and the holiday days off), the debit (the absences sent to the bank, the lateness, the early leaves and the compensations), the adjustments, the balance hours paid, the expired hours (taken out in the month their deadline ends), the hours over the ceiling and under the floor and the balance.
- A closing usually ends in the middle of a month, so the closing and the termination save the months and a closed period shows the saved ones, even when the data changed after it. A closing saved without them is a single row; the months saved before #224 read the ceiling and the floor as zero, and the ones before #286 the paid hours, and the PDF shows these three only when there are any.
- The employee outside the journey control, and the one whose period had no movement under regime versions that don't use the bank, get "Sem banco de horas no período", and a termination adds its settlement.
- "Extrato do banco" in `/relatorio-de-horas` downloads the period on screen (one page per employee with the declaration and the signatures), and `/meu-ponto` the employee's statement of a closed period, with the employee taken from the signed-in account. The statement lists the time sheets of its months the employee agreed with (see [time sheet](./time-sheet.md#signature-229)).
