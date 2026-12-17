# Activity log (#226)

Code: `src/models/audit-event/`, `src/repositories/audit-event-repository.ts`, `/atividades`, `src/app/utils/audit-event.ts`.

- The changes to the company's data (the justifications, the day adjustments, the shift links and patterns, the rest rule generation of a month, the hours bank closings, adjustments, payments and terminations, the absences discounted from the salary, the employee's registration and previous contracts, the holidays, the journey rules, the overtime bands, the journey regime versions, the members, the device credentials and the payroll codes) are saved in `audit_events` and shown in `/atividades`, an `editOnly` page for the owner and the admins, filtered by period (`?inicio=`, `?fim=`, the current month by default), member (`?membro=`, the copied name, so a member who left is still found), employee (`?funcionario=`) and type (`?tipo=`), 100 per page (`?pagina=`).
- Each event holds the member (`actor_id`, without a foreign key, so the log outlives the account, and `actor_name`, a copy), the type of the record and its id (no foreign key, so a removed record keeps its events), the action (`create`, `update`, `remove`), the source (`manual`, or `import` for the report import, one event per record), the affected employee (cascaded by the discard of #170), a summary and the `before` and `after` of the changed fields only.
- The snapshots hold the raw values, with the relations by name (the type of a justification, the pattern of a link), and the page labels and formats them at display, reusing the option labels of each form.
- A key matching `SENSITIVE_FIELD` (a password, a token, a hash, a certificate) never reaches the log, and an update that changed nothing saves no event.
- What the synchronization agent writes isn't audited, and the punches keep their own history (see [punch records](./punch-records.md#history-197)).

## Writing an audited change

- The member comes from the session (`requireCompany` returns `actor`), passed by the action as the model's last argument (`withActor(model.method, actor)` with `handleFormAction`). The tests write as `TEST_ACTOR` (`src/tests/_utils/audit.ts`).
- The model builds the event (`buildAuditEvent`, from a snapshot function of its domain) and the repository saves it in the transaction of the write: each audited write takes an optional `audit` builder, called with the written rows, and runs through `writeAudited` or `insertAuditEvents`, so a refused write saves nothing.
- A new audited domain adds its type to `AUDIT_ENTITY_TYPES` and its labels, its `?tipo=` param, and its fields to `FIELDS` in `src/app/utils/audit-event.ts`.
