# Vacations

Code: `src/models/vacation-plan/`, `src/models/collective-vacation/`, `/ferias`.

## Periods (#141)

- Each employee's vacation follows the periods of the CLT, counted from the admission date: each 12 months of contract (the acquisition period) give a vacation taken in the next 12 (the concession period, arts. 130 and 134), and the days after it are paid in double (art. 137). An employee without an admission date has no periods, and the page asks for it.
- The page of a year lists, by employee, the acquisition periods whose concession period reaches it, or that hold a vacation taken in it (late), for the active employees and the inactive ones with a vacation in the year.
- The days (30, 24, 18, 12 or none, art. 130) count only the absences discounted from the salary of the acquisition period until today (#136), since one sent to the bank or swapped for a day off was compensated.
- Selling a third of them (the abono pecuniário, art. 143, one per employee and acquisition period) leaves the rest.
- The notice and payment deadlines (arts. 135 and 145) belong to the payroll.
- A pending item warns of the active employees whose concession period ends in up to `VACATION_DEADLINE_WARNING_DAYS` (60) days without every vacation day planned.

## Vacation periods

- A vacation is a period of dates with the start of its acquisition period, saved since a late vacation falls in the concession period of the next one.
- It starts after the acquisition period, never overlaps another vacation of the employee and never starts in the 2 days before a holiday or an `off` day of the employee's schedule (art. 134, § 3º).
- Every change, the sale included, must still let the days be split into up to 3 periods, one of at least 14 days and the others of at least 5, with less than 14 days taken at once (art. 134, § 1º), so a change that would leave days no period can take is refused.
- Registering a vacation creates a whole-day justification with its dates, of a type the user picks (there is no fixed vacation type: the default "Férias" can be edited or removed), and links it to the period, which can't change or be removed until its justification is removed.

## Leaves of art. 133 (#165)

- Each justification type has a vacation effect: `none`, `paid-leave`, `company-shutdown` or `inss-benefit`. The periods are built in order from the whole-day justifications, the ones to come included and the registered vacations left out.
- Each effect counts alone, only its days inside the period: more than 30 uninterrupted days of paid leave or of company shutdown, or more than 180 days of the INSS benefit, even interrupted (only its inciso says "embora descontínuos"; the accountant validates the limits).
- A lost period gives no day and ends with the leave, the adjoining whole-day justifications of any effect included, and the next one starts on the following day (§ 2º). `/ferias` shows it from the year of the loss, with the reason and the new period.
- A vacation whose acquisition start is no longer the start of a period (a restart or another admission date) is marked "Sem período aquisitivo", and one in a lost period "Período sem direito a férias": both can only be removed.

## Readmission

- A readmission within `READMISSION_DAYS` (60) of the dismissal (art. 133, I, #182) continues the period in progress at the dismissal, with its end and the later periods moved by the days between the contracts, which are no absence ("Continua após a readmissão").
- The periods completed by a dismissal, and the one in progress when the readmission comes later, were paid by the termination: they are settled on the dismissal date, with nothing left to plan, no deadline and no change of their vacations ("Quitado na rescisão"), and the new contract starts its own count.
- Whether the proportional vacation paid by the termination changes the period that continues is for the accountant to confirm.

## Collective vacations (#166)

- The férias coletivas (CLT arts. 139 and 140) are planned for the company or for a group and the groups inside it. Each one has 10 to 30 days, and each employee takes at most 2 in the calendar year of the start date.
- Saving registers everything in one transaction: the vacation periods of each employee with their justifications, and the paid leave of the days past the ones the employee is entitled to, never discounted later. The types picked for both must excuse.
- The form always shows the preview first, the same plan that saving writes.
- Updating replaces everything the collective vacation created, so saving it again is how to recalculate it (a new absence, someone hired later, a justification removed), which the `outdated-collective-vacation` pending item asks for by comparing it with a new plan. Its periods never change on their own.
- The days to take come from the acquisition periods whose concession period holds the start date, the oldest first, since the older ones were usually taken before Easy Ponto.
- In the first year of the contract, the first day starts a new acquisition period: the one before it ends with its twelfths (a fraction over 14 days counts as a month) and gives the proportional days, rounded up, whose balance is taken in the next 12 months. A contract without a twelfth only gets the paid leave, and nothing restarts.
- The collective periods don't follow the split of art. 134, § 1º: they are taken apart, one of at least 14 days counts as the long period and less than 5 days left are taken at once.
- A start in the 2 days before a holiday is refused, and before a day off of the schedule it is only warned of, in the preview and by the `collective-vacation-start` pending item, since the days off alternate (the accountant validates it).
- Whoever has a vacation or any justification on the dates, is admitted after the start or would lose a vacation planned for later is left out and listed, and an employee without an admission date refuses the plan. Someone dismissed later keeps it on an update.
- A group with a collective vacation can't be removed, nor can a collective vacation that restarted the period of someone in a later one.
- The page shows the 15 days' notice as a reminder only (art. 139, §§ 2º and 3º).
