# Time sheet: Espelho de Ponto, AEJ and signature

Code: `src/models/time-sheet/`, `src/models/signing-certificate/`, `src/models/time-sheet-signature/`, `blocks/time-sheet-pdf/`, `/espelho-de-ponto`, `/assinaturas`, the downloads of `/meu-ponto`, `src/app/api/downloads/`.

## Data (#143)

- Portaria 671, arts. 83 to 85. `timeSheetModel.find` gathers, for a period and one employee, chosen employees or the whole company, each employee's days (the journey, the shift day and the justifications), the totals and the bank movements of each day (the hours banked at the ratio of the regime and the ones deducted, as the ledger counts them).
- The company's time sheet lists only whoever punched or had a workday in the period.

## Espelho de Ponto

- Downloaded as a PDF rendered with `@react-pdf/renderer`, one page per employee, with the fields of art. 84: the punches of the REP and the treated ones apart, the reasons, the night hours by the reduced hour and the suppressed break and rest. The marks of the schedule are `P` (a pre-assigned break) and `X` (a day worked by the schedule under the records by exception).
- `/meu-ponto` downloads the employee's month (art. 84, parágrafo único), with the employee taken from the signed-in account.
- The documents are files the client downloads, streamed by Route Handlers (see the project structure in `AGENTS.md`), since the Espelho de Ponto of the whole company over a long period passes the 4.5 MB of Vercel (#205).

## Hours evolution (#218)

- The "Modelo" of `/espelho-de-ponto` also downloads, from the same data, the report the store used in the Secullum to check the period of every employee at once: a report to check, not a document of Portaria 671, so it has no declaration or signatures.
- The days are in columns, in blocks of `HOURS_EVOLUTION_DAYS_PER_BLOCK` (16, what the A4 landscape page fits): the active marks (the disregarded ones left out, since they don't count), the occurrence of the day, and a row per value (the expected and worked hours, the absences, the lateness, the early leaves and a row per percentage of overtime and night hours the employee had), empty on a day not calculated, with the total of the period in the last block.

## AEJ

- The AEJ of the whole company follows the layout of Anexo VI: records 01 to 05, 07, 08 and 99 and the signature line, in ISO 8859-1 with CRLF, the free texts without the pipe, `-0300` as the offset, since Brazil has no daylight saving time.
- Record 02 is written per device with punches in the period, each mark naming its REP.
- Record 06 is only for an employee with two links in the AEJ, which Easy Ponto doesn't have, and record 07 has no "folga compensatória de feriado", since the day the holiday rest is taken isn't saved.
- The first entry of a day without a schedule takes the employee's usual schedule, which the layout requires.
- The marks of the schedule are records 05 with the source `P` (a pre-assigned break) or `X` (the records by exception), without the REP or a reason.
- It asks for the CPF of every employee of the period and the serial number of each REP a punch of the period came from.
- The download is a ZIP with the `.txt` and its detached signature (`.p7s`).

## Signing certificate

- The AEJ is signed with the company's ICP-Brasil A1 certificate (Portaria 671, arts. 86 and 88), one per company, sent in `/configuracoes/empresa`. Each company sends its own certificate (decided in #143), so its holder is the developer the AEJ names in record 08 (the name and the document read from the common name of an e-CPF or e-CNPJ), with the email the editor types, which the certificate doesn't hold.
- The file and its password never reach the client, like the device password, and saving without a file changes only the email.
- `node-forge` reads the file, since it knows the legacy algorithms many A1 certificates use, and `pkijs` signs, since only it writes the `signingCertificateV2` attribute of CAdES (RFC 5035): a detached CMS SignedData with SHA-256, the content type, the signing time and the message digest.
- The tests build a self-signed certificate (`createTestPfx`) and check the signature, so no real certificate goes into the repository.

## Signature (#229)

- The electronic signature replaces the employee's signature on paper. In `/assinaturas` an editor sends a calendar month that already ended to the employees of its time sheet who have an account, every one by default (one request per employee and month, kept when sent again, with the sender without a foreign key and a copy of the name). The month is the calendar month of the time sheet of `/meu-ponto`, never the hours bank closing.
- In `/meu-ponto`, the employee downloads the time sheet of each month sent and answers "Concordo" or "Discordo", with a required comment to disagree. Every answer is kept, and the last one counts. The action takes the company and the employee from the session and the IP and the browser from the request, never from the form.
- The answer saves the SHA-256 of the employee's time sheet (the marks, the treatments, the justifications, the calculation of each day, the totals and the bank movements, without the ids, the timestamps and what changes with the passing days, such as the alerts and `canUseRest`), and the form sends the hash it showed, so an answer to data that changed since is refused.
- The status (`not-sent`, `pending`, `agreed`, `disagreed`, `outdated`) is computed on each read like the outdated terminations: a last answer whose hash differs from the time sheet now is `outdated`, and the month goes back to the employee.
- Recomputing every month on each read is costly, so the pending items and `/meu-ponto` check again only the months from the start of the open hours bank period (or the last `SIGNATURE_CHECK_MONTHS` without a closing), since the punches and the justifications of a closed period can't change, while the month opened in `/assinaturas` is always checked.
- The pending items list the signatures still waiting for the employees, one item per month, and the disagreements, keyed by the answer, so a new disagreement comes back after a dismissed one.
- The Espelho de Ponto of exactly one calendar month shows "Assinado eletronicamente pelo trabalhador em …" with the hash in place of the employee's signature line. The bank statement, whose period is a closing and not a month, keeps the employee's signature and lists the time sheets of its months they agreed with.
- The validity of the simple electronic acceptance (MP 2.200-2/2001, art. 10, § 2º) is confirmed with the accountant (#171).
