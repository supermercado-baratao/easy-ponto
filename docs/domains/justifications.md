# Justifications

Code: `src/models/justification/`, `src/models/justification-type/`, `/tipos-de-justificativa`, `blocks/justification-type-form/`, `blocks/bulk-justification/`, `src/app/utils/justification.ts`.

## Types

- A company is created with the default types: "Compensação", which deducts from the hours bank, and "Abono", "Atestado médico", "Ausência legal", "Férias", "Licença" and "Benefício do INSS", which excuse. They are editable and removable like any other. The list is a product organization, not a legal one.
- A type has only a name, unique per company whatever the case: the codes of a report are linked to the types by the import (see [report import](./report-import.md#justification-codes)), so a type needs no code of its own.
- Its optional description says what it is and when to use it, and the default types come with one. A change to a default description goes in a data migration that only updates the rows still holding the previous text, so a description the company edited is kept.
- `counts_as_absence` says whether the absenteeism counts it, apart from its effect on the hours bank (on by default in "Atestado médico", "Licença", "Ausência legal" and "Benefício do INSS", set for the companies created before it by a data migration that matches the names).
- `requestable` (off by default) says whether the employee may ask for it in `/meu-ponto` (see [employee requests](./employee-requests.md)).
- `vacation_effect` says how its whole days count for the vacation (see [vacations](./vacations.md#leaves-of-art-133-165)).
- "Folga" is only the weekly rest of the schedule; a day deducted from the hours bank is a compensation.

## Justifications

- A justification covers whole days or a time of the day. Its optional note ("Observação") holds the reason of that case, such as the motive of an "Abono": the label ends with it, so it shows in the tooltip and the accessible name of the punch records table, and the short label of the cell leaves it out.
- A vacation, a collective vacation and an approved employee request create justifications (see their documents).

## Bulk justification (#221)

- "Justificar vários", in `/registros-de-ponto` and `/ponto-diario`, saves the same justification for several employees in one insert, after a preview of the same plan.
- It never replaces a justification: whoever has one that overlaps is left out, as in the collective vacations, and so is whoever has a termination on one of the days, since it was paid.
- The company's closing holds every employee, so dates in its closed period refuse the whole batch, as does an employee or a type of another company, and saving with everyone left out is refused.
- The sheet picks the employees with `blocks/users-filter.tsx` without the URL, with an `idPrefix`, since `/ponto-diario` also has the page's filter, filtering on the client: filtering marks everyone it finds, and each one can be unmarked. Only an editor's page reads the employees with their organization for it.
