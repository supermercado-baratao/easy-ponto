# Journey settings: rules, overtime bands and regime

Code: `src/models/journey-rules/`, `src/models/journey-regime/`, `/configuracoes/regras-da-jornada`, `/configuracoes/adicionais` and `/configuracoes/regime`, `src/app/utils/journey-regime.ts`.

Scales, workloads, overtime and the rules of a collective agreement are the company's configuration: the defaults only help a new company and follow the law without any agreement, whatever its sector. Each company configures what its agreement changes, and the accountant validates it; Easy Ponto only supports the options and doesn't check the agreement itself.

## Journey rules

- One row per company (`journey_rules`): the tolerances (per punch and per day, in minutes), the alert limits (the longest break, the longest stretch without a break, `max_break_shift` of the break map and `max_paid_break`), the alert of the extra minutes (`extra_minutes_limit`, empty to turn it off, and `extra_minutes_min_days`, the days in a month that make a pending item, see [journey](./journey.md#extra-minutes-355)) and the legal limits of the alerts (`min_break`, `min_rest_between_journeys`, `max_daily_overtime`, see [journey](./journey.md#legal-limits-139)). The daily limit is only the one of the regime (#334): two limits with the same default let a company change one and keep the alerts of the other.
- A company is created with the rules of the CLT (`DEFAULT_JOURNEY_RULES`), which a collective agreement may change.
- A tolerance past the CLT's (5 minutes per punch and 10 a day, art. 58, § 1º) is accepted up to `MAX_TOLERANCE`, and the form warns that it depends on the collective agreement, since the TST still diverges on it.

## Overtime bands

- The percentages are bands per day kind (workday, day off and holiday), each with a limit of overtime minutes in the day (`up_to`) and the last one, without a limit, for the remaining hours (e.g. the first 2 hours at 50% and the rest at 100%). Saving replaces every band of the company.
- A company is created without bands, since each company follows its own agreement, and isn't configured until every day kind has them. The form of a company without bands proposes the percentages without an agreement (`LEGAL_OVERTIME_PERCENTAGES`: 50% on a workday, CF/88, art. 7º, XVI, and 100% on a day off and a holiday, Lei 605/1949, art. 9º), but saves nothing until the company confirms them: many agreements pay more, and a wrong percentage changes what each employee is paid (#282). The guide `guias/adicionais-de-hora-extra.md` explains the day kinds, the bands and where to find the agreement's.
- Every band is at least `MIN_OVERTIME_PERCENTAGE` (50%, CF/88, art. 7º, XVI), which no agreement may lower (CLT, art. 611-B, X). The form warns of a holiday band below 100%, which is only due without another day off (TST, Súmula 146), so it doesn't block.

## Journey regime

The regime belongs to the company, not to a group of employees. It has versions by start date (`journey_regime_versions`, unique per company), and the version of a date is the latest one starting on or before it, with the oldest one covering the dates before it, so a company keeps at least one version (`LastJourneyRegimeVersionError`).

### Default versions

- `DEFAULT_JOURNEY_REGIME_VERSIONS` follow the law: 44 hours and 1 rest from the CF/88, 42 hours and 2 rests from 16/12/2026 and 40 hours from 16/12/2027 (EC 141/2026).
- Without an agreement the CLT has no hours bank, so they pay the overtime, discount the absences from the salary and pay the worked holidays in double (Lei 605/1949, art. 9º), with no bank basis, no holiday limit and the negative balance waived at the termination.
- The defaults only apply to a new company.

### Limits and rests

- The form of a version copies another one (the hours bank, the absences, the holidays and the termination), but never its date, limits and rests, which are what tells two versions apart (#361).
- The daily limit (of the normal load, so 08:24 for a 5x2 of 42 hours) and the weekly limit, checked each Monday to Sunday week or by the weekly average of the calendar month (`month-average`, Portaria MTE 2.041/2026).
- The rests per week, counted in one of three modes:
  - `week`: each Monday to Sunday week.
  - `month-average`: the compensatory regime of a collective agreement, with `getMonthlyRests` rests in the calendar month and at most `MAX_WORKDAYS_IN_A_ROW` workdays in a row (Portaria MTE 2.041/2026, art. 5º). The rests round up (art. 4º, § 4º, as rectified on 25/11/2026): for 2 a week, 9 in a month of 29, 30 or 31 days and 8 in a February of 28 days.
  - `week-compensated`: the weeks of the schedule without the adjustments of the day (`scheduledKind`), and in each calendar month every rest of the schedule that became work has a rest in its place, on a workday of the schedule of the same month, with the same limit of workdays in a row (#285). A company that moves the fixed rest into a window of the month (the rest rules) has weeks with a single rest, compensated in the month, and in the months where neither Sunday nor the fixed rest falls 5 times the schedule has 8 rests, which moving them doesn't change. The consolidated Portaria measures the compensatory average by the total of the month, not by compensating the moved rest, so this mode is an option beside `month-average`, which the company chooses and the accountant validates.
- The most weeks between two Sunday rests, for everyone (4 by Portaria MTE 2.041/2026, 3 in commerce by Lei 10.101/2000, a setting of the company) and for women (CLT art. 386).
- The optional `holiday_limit`, the most hours of a holiday's schedule (the `holiday-limit` pending item).

### Overtime and the hours bank

- The overtime destination: `bank`, `pay` or `mixed`, which pays the percentages marked paid. The editor may still pay balance hours or discount an absence from the salary case by case (see [hours bank](./hours-bank.md#case-by-case-286)), without a new version. Each percentage has a compensation ratio from 1 to 5 (`overtime_policies`); a percentage without one is banked 1 by 1, so a new band needs no new version.
- The legal basis of the bank: `collective`, `written-individual` or `same-month` (an individual one, tacit or written, which only compensates in the same month), by CLT art. 59, §§ 2º, 5º and 6º. Its deadline is the same month, a number of months up to the basis's maximum (12 for the collective, 6 for the written individual) or a number of days (#286), counted from the day worked, up to `MAX_BANK_DEADLINE_DAYS` (365 and 180, which always fit in those months). The hour may still be compensated on the last day of the count, so with 40 days the hour of 10/01 expires after 19/02: an agreement may count the deadline in days, like the 40 of the supermarkets of Brumado (CCT SINDSUPER × FECOMBASE 2025/2026, cl. 18, § 2º), for which 1 month expires the hours too early and 2 months too late.
- The basis, the deadline, the ceiling and the floor are saved only for a version that uses the bank (`usesHoursBank`: an overtime destination other than `pay`, an absence sent to the bank, the fallback included, or the `rest` holiday treatment).
- The optional `bank_ceiling` and `bank_floor` (#224, see [hours bank](./hours-bank.md)), which only an agreement sets.
- The `part_time_overtime_destination`: `pay` (the default) or `next-week` (CLT art. 58-A, § 5º), which needs no bank basis: the part-time overtime becomes a lot of ratio 1 that expires on the Sunday of the following week and is paid when not compensated by then.

### Absences, holidays and the termination

- The unjustified absence treatment: `bank`, `salary` or `rest` (a day off of the month not yet given), with a fallback (`bank` or `salary`) saved only for `rest`.
- The `holiday_schedule`: `off` (only who is scheduled for the holiday works) or `schedule`. It is `null` until the company chooses, and then the holiday follows the schedule, as it did before the field existed (#333). The form keeps the `null` apart from `schedule`, so a company that never chose isn't taken for one that did (#338). A holiday may have a rule of its own (see [holidays](./holidays.md)).
- The worked holiday treatment: `overtime`, `rest` or `pay` (see [journey](./journey.md#holidays)), with the rest by the schedule or fixed minutes, saved only for `rest`.
- The `weekly_rest_loss`: `absence` (the default) or `absence-and-lateness` (see [hours bank](./hours-bank.md#absences-and-the-weekly-rest)).
- The treatment of the negative balance per dismissal reason (`waive` or `discount`, see [hours bank](./hours-bank.md#terminations-142)); the form asks for the reasons it is discounted for.

### Optional features

- The night work, the records by exception and the paid breaks are turned on per version (see [journey](./journey.md)).

## Checks over the schedules

- The limits read the normal load of each day, without the planned overtime (#300).
- `findRegimeLimitBreaks` checks the daily limit of each pattern version against the regime versions in effect in a period, taking its heaviest day, the times of its periods and stages included.
- `findAssignmentRegimeLimitBreaks` checks the weekly limit by link (#299): the link's start and fixed days off say which days the employee works, so a pattern of six days doesn't pass the limit for whoever has a fixed day off and works five. It takes the heaviest Monday to Sunday week of the link's days (or the heaviest month, which may start on any of them), and a pattern nobody follows isn't checked. A version with month periods or a monthly rotation doesn't repeat with the cycle, so its days are the ones of the calendar, from the Monday of the period to its end.
- A pattern may have a daily limit of its own (`shift_patterns.daily_limit`, #334), which replaces the one of the regime in every check: longer days compensated by shorter ones in the same week usually depend on an agreement, so the exception is saved where it happens instead of raising the limit of the whole company. `getDailyLimit` gives the limit of a day.
- A pattern with `monthly_compensation` (the 12x36) has no daily limit and checks the weekly limit by the average of each calendar month (Decreto 13.173/2026, art. 3º).
- `findDayRegimeLimitBreaks` checks the same limits over an employee's days (the rest swaps of the employee requests).
- `findWeeklyRestBreaks` and `findSundayRestBreaks` check each employee's days, never the company's opening days, since each employee follows a schedule of their own: the weeks (by the version in effect on their Monday) or the months below the rests, the months whose moved rests weren't compensated, the runs of more than 6 workdays outside the `week` mode and the Sunday that completes the interval without a Sunday off (by the employee's `sex`). A day off is an `off` day of the schedule, even on a holiday, but never a workday the holiday turned off (`holidayOff`, #333), and a week or a month with a day without a schedule isn't checked.
