# Holidays

Code: `src/models/holiday/`, `/feriados`, `blocks/holiday-form/`.

- A holiday has a recurrence: `once` (its date), `yearly` (the day and month of its date) or `easter` (a number of days from the Easter of each year, with no date, kept between `MIN_EASTER_OFFSET` and `MAX_EASTER_OFFSET` so it stays in the year of its Easter).
- The `yearly` and `easter` ones have an optional first and last year, so a change keeps the history: updating or removing one from a year after its first year ends it in the year before, and the update saves the new rule as another holiday from that year. Without that year, the change applies to every year (fixing a mistake).
- Only the same rule conflicts in common years, besides a `once` holiday on the date of another one: a fixed and a moveable holiday may fall on the same date in some year (Good Friday on Tiradentes).
- A new company starts with the national holidays (`getNationalHolidays`), like its other defaults, since the law sets them for every company; the state and municipal ones are its own to add (#282). The fixed ones are saved as `yearly` and the Easter-based ones as `easter`, for every year.
- The national holidays button adds back the ones missing, such as the removed ones or those of a company created before #282.
- A holiday marked `optional` (ponto facultativo, as the button saves Carnaval and Corpus Christi) is never a holiday in a calculation: the journey, the hours bank, the rest rules, the schedule report and the pending items treat the day as a day of the schedule, and only the display shows its name.
- A holiday covered by a 12x36 is a day of the schedule for that pattern (see [shift patterns](./shift-patterns.md#12x36-160)).
- The form is also used by the resolution dialog of the report import.
- Switching the form to `easter` with no days fills them from its date (#317), since the report import only knows the date of a moveable holiday (`23/05/2026` is 48 days after the Easter of 2026).
