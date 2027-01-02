# Employee requests (#227, #228)

Code: `src/models/employee-request/`, the day menu and "Minhas solicitações" of `/meu-ponto`, `/solicitacoes`, `blocks/employee-request-status-badge.tsx`.

## Asking

- The employee asks in `/meu-ponto`, from the day menu the page passes to the punch records table:
  - "Solicitar inclusão de batida": a time on a day up to now and a punch reason that allows the inclusion, whose name the request copies, since the punch keeps the reason's text.
  - "Justificar ausência": whole days of a justification type marked `requestable`.
  - "Solicitar troca de folga" (`rest-swap`, #228): on a day off still to come, in its menu or in the button of the page, which lists the ones that can be swapped (#361), the workday to rest on instead, with a required note, the reason, since the swap changes the plan of the company.
- The other two take an optional note.
- No attachment is ever saved, not even the medical certificate, since it is health data (LGPD, art. 11): the employee hands it to the company as before.
- The actions take the company and the employee from the session, never from the client. "Minhas solicitações" shows only the employee's own, where a pending one can be cancelled; another employee's request is reported as missing.
- A request is refused in a closed hours bank period, on a minute with a punch, on a period with a justification and while the same punch, an overlapping period or a swap of one of the same days is still pending.

## Rest swaps

- The page offers only the days that can be swapped. A swap is refused, on creation and on approval, on a day up to today or past the end of the next month, in a closed hours bank period, on a day held by an adjustment other than a rest rule's (the rule generates its own again from the manual ones), on a holiday, on a day off that isn't an `off` day of the schedule or has no usual workday of a link to take, and on a new day that isn't a `work` day.
- A pending swap shows, without blocking, what approving it breaks: the months of the two days are planned with and without it, and only the new breaks count (the restrictions between employees, the weekly and Sunday rests, the limits of the regime over the employee's days and the limits of the contract), labeled like the pending items. Approving a request with warnings asks for a confirmation.
- The day of an approved swap shows its note in `/calendario` ("Troca de folga") and in the day menu of `/registros-de-ponto` ("Ver troca de folga").

## Reviewing

- `/solicitacoes` lists the company's requests by status (`pending`, `approved`, `refused`, `cancelled`, `?situacao=`, the pending ones by default, oldest first). The viewer sees the page without the buttons, and the sidebar counts the pending ones only for an editor.
- Approving, in the same transaction that marks the request, includes the punch with an event of source `request`, saves the justification with its activity log event, or saves the two days of the swap (`work` on the day off, with the usual workday, and `off` on the new day, of origin `request`, linked to each other and to the request, with their activity log events).
- The approval only changes a pending request, so two members deciding at once never both win. It is refused again in a closed hours bank period, on a minute that has a punch since, on a period that has a justification since and on a swap whose day changed since.
- Refusing takes a reason, which the employee sees. Both save the reviewer (without a foreign key, with a copy of the name) and the time.
- The punch or justification the approval created has no foreign key, so removing it later keeps the request, and a removed justification type leaves the request without one, which refuses the approval.
- A pending request is a pending item that only an editor sees and can't be dismissed: approving or refusing it clears it.
