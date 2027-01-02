# Justifications

Code: `src/models/justification/`, `src/models/justification-type/`, `/tipos-de-justificativa`, `blocks/justification-type-form/`, `blocks/bulk-justification/`, `src/app/utils/justification.ts`.

## Types

- A company is created with the default types: "Compensação", which deducts from the hours bank; "Abono", "Falta justificada", "Atestado médico", "Declaração de comparecimento", "Ausência legal", "Férias", "Licença" and "Benefício do INSS", which excuse; and "Suspensão disciplinar" and "Licença não remunerada", which discount from the salary. They are editable and removable like any other. The list is a product organization, not a legal one.
- The default types added later reach the companies created before them by a data migration that skips a type of the same name, whatever the case (#290).
- "Abono" is the time the company grants on its own (an early leave, a holiday bridge) and "Falta justificada" (#319) an absence of the employee that the law doesn't cover and the company accepts: both excuse, but only the second is an absence, so the absenteeism tells them apart.
- "Declaração de comparecimento" excuses by default, but the law only guarantees the cases of CLT art. 473, so each company decides whether it excuses or deducts it.
- A type has only a name, unique per company whatever the case: the codes of a report are linked to the types by the import (see [report import](./report-import.md#justification-codes)), so a type needs no code of its own.
- Its optional description says what it is and when to use it, and the default types come with one. A change to a default description goes in a data migration that only updates the rows still holding the previous text, so a description the company edited is kept. Its first sentence says when to use the type and is the only one shown at first: the rest, such as the cases of the law, opens on demand (#361).
- The effect says where the justified time goes: `deduct` takes it from the hours bank (a compensation), `excuse` forgives it, and `salary` (#290) leaves it out of the bank and discounts it from the salary, with the absences discounted from the salary (see [hours bank](./hours-bank.md#absences-and-the-weekly-rest)). A day the employee isn't paid, such as a suspension or an unpaid leave, is neither a debt in the bank nor a forgiven absence. The collective vacations only take the `excuse` types.
- `counts_as_absence` says whether the absenteeism counts it, apart from its effect on the hours bank: the absenteeism measures the time the employee didn't work, whatever the reason, so an absence the company accepts counts too, while one it planned or granted, such as the vacation, the compensation and the "Abono", doesn't (on by default in "Falta justificada", "Atestado médico", "Declaração de comparecimento", "Licença", "Ausência legal" and "Benefício do INSS", set for the companies created before it by a data migration that matches the names, and "Falta justificada" by the migration that adds it).
- `requestable` (off by default, on in the default "Compensação" and "Atestado médico", the most common requests; the migration of #290 leaves the existing companies' flags alone, so what the employee sees only changes by the company's decision) says whether the employee may ask for it in `/meu-ponto` (see [employee requests](./employee-requests.md)).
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
