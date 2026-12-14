# On-call and standby (#168)

Code: `src/models/standby-period/`, `/sobreaviso`.

- The time at the disposal of the company outside the journey (CLT art. 244, §§ 2º and 3º, applied by analogy): `on-call` (sobreaviso, at home, up to 24 hours, paid 1/3 of the hour) and `standby` (prontidão, at the company, up to 12 hours, paid 2/3).
- Each period has the start and the end, and the limit is of the scale, so the adjoining periods of the same type count as one. The periods of an employee never overlap.
- The standby itself isn't punched: the punches inside a period are journey, by the same rules as any other, and are taken from the time at disposal, as are the schedule of the day (an absence never becomes on-call time; on a holiday the schedule doesn't count) and, without a meal facility, the 7th hour of a standby scale (art. 244, § 4º). An entry without its exit takes nothing, and the page asks to treat the punch.
- The hours count on the calendar day they fall on, up to today and to the dismissal date, so a period may be split between two closings.
- The hours bank gets the on-call and standby minutes of each employee in full (the payroll applies the fraction) and outside the balance, saved by the closings and the terminations and shown in the hours and accounting reports.
- A period that starts in a closed period can't be created, changed or removed, even when it ends after it, and an employee outside the journey control (art. 62) can't have one.
- They aren't in the Espelho de Ponto, the AEJ or `/meu-ponto`.
