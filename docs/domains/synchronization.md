# Synchronization: the agent, the AFD and the devices

Code: `src/agent/`, `src/models/synchronization/`, `src/models/synchronization-token/`, `src/entry/synchronization-api.ts`, `src/app/api/synchronizations/`, `src/infra/realtime.ts`, the agent, history and devices sections of `/configuracoes/relogio`, the "Sincronizar" button of `/registros-de-ponto`. Guide: `guias/agente-de-sincronizacao.md`.

## The agent (#196)

- The time clock is on the store's network and the app outside it, so the device is read by the synchronization agent, a program without a UI or a database that runs at the store from the image `ghcr.io/supermercado-baratao/easy-ponto-agent` (`Dockerfile.agent`, `compose.agent.yaml`).
- Nothing at the store may hold the database credentials or reach another company's data: the agent holds only `EASY_PONTO_URL` and `EASY_PONTO_TOKEN`, the company's token (`synchronization_tokens`, one per company, saved as its SHA-256 hash and shown once in `/configuracoes/relogio`; generating another one invalidates it).
- `EASY_PONTO_URL` may list several addresses of the same app (the same database), so one token serves them all, and each request goes to them in order (#308). The agent passes to the next address only when the response didn't come from the app (no answer, or a body without the `message` every error of the app has, such as a hosting's error page): an error of the app (a wrong token, a run already running) would show the same on any address, and passing it over would hide it. Repeating a request on the next address is safe, since the records are saved once. Any malformed address stops the agent on start, since a typo in a fallback address would only show when it's needed.
- On start, the agent calls `POST /api/synchronizations/check` on every address and logs the company it reached or why it failed, so a wrong address or token shows before the first synchronization. It also logs each change of the address in use.
- The agent may import only the device adapters, the runners and the types and utils of the synchronization and the device commands, and `infra` (`no-restricted-imports`), so its bundle (`pnpm agent:build`) holds no code of the database.
- Its Route Handlers only call `handleSynchronizationRequest`, which takes the company from the token, never from the body, and answers a `KnownError` with its `message`, `action` and status.
- Every `SYNCHRONIZATION_INTERVAL_HOURS` (2), `runSynchronization` goes through the steps of `TSynchronizationClient`: `start` (`POST /api/synchronizations`) returns the device credentials and where to read from, `sendDevice` the users, the company data and the serial number, `sendRecords` the AFD in batches of `AFD_LINES_PER_BATCH` (the 4.5 MB body limit of Vercel), and `finish` or `fail`.
- `.github/workflows/release.yml` publishes the agent's image (see the production section of `AGENTS.md`). On a pull request it only builds the image when a path of `on.pull_request.paths` changes, so a module the agent starts to import, directly or through another module, goes into that list in the same branch, or a change to it breaks the image unnoticed until the next tag (#276). The bundle's own files are listed by `pnpm exec esbuild src/agent/main.ts --bundle --platform=node --metafile=meta.json --outfile=/dev/null` (the `inputs` of `meta.json` outside `node_modules`); a module imported only for its types never reaches the bundle.

## Synchronizing on demand (#206)

- The "Sincronizar" button asks the agent for a run right away, with "Novas batidas" (from the marker) or "Período" (a start and an end date). The request is refused while a run is running and when the agent isn't present on the company's Ably channel (`SynchronizationAgentOfflineError`).
- The message published on Ably holds only the request and its `requestId`, never personal data (LGPD). The key of Ably (`ABLY_API_KEY`) is only in the app: the agent gets a short-lived token (`POST /api/synchronizations/realtime-token`) that only subscribes to and enters the presence of its company's channel, and the response names the channel, since the agent doesn't know its company.
- The agent passes the request to `start`, which saves the `request_id` and the period, and the browser follows the run by the `requestId` (`checkSynchronization`, polling, giving up after `REQUEST_START_TIMEOUT_SECONDS` without a run), so the browser never connects to Ably and each store uses one connection. If Ably fails, the interval of the agent goes on.
- Without `ABLY_API_KEY` (local development, the tests), the request runs the steps on the server through a client that calls the model, where the device is reachable.
- A period reads the AFD from its start date, which can't come before the start date of the synchronization nor end after today, and saves only the punches between the two dates, still skipping the saved NSRs. Its batches are checked without the marker (`checkPeriodSequence`), and the marker only moves when the batch holds the marker's record and the records after it follow without a gap inside the period (`findPeriodMarker`), since a record it passed would never be read again.

## Runs and the marker

- Each run is a row of `synchronizations` (the origin, `automatic`, `manual` or `file`, the period of a manual one, the status, the NSRs read, the records saved and the error), shown in the history of `/configuracoes/relogio` (the last 5, and the 20 of `SYNCHRONIZATION_HISTORY_LIMIT` in a sheet). The status at the top of the page says whether the agent works (in order: no token, waiting for the first run, a run in progress, the last run failed, overdue as in the pending item, working; waiting stays past the overdue limit, since an agent that never ran was never set up) and the next run, counted from the last automatic one, since the agent runs on a timer of its own that a manual run doesn't move.
- A partial unique index on the running run of a company is the lock (`SynchronizationRunningError`), and a run started more than `STALE_SYNCHRONIZATION_MINUTES` ago is failed as interrupted when the next one starts.
- The first run of a device reads the AFD from the company's start date (`devices_credentials.sync_start_date`, required), and the next ones from the device's marker (`devices.last_nsr`, the last NSR received of any record type, and `last_record_hash`, the hash of its line).
- The device answers the marker's record again (`initial_nsr` is inclusive), so `checkSequence` refuses the whole batch when it is missing or changed or the NSRs skip one (`AfdMarkerMissingError`, `AfdMarkerChangedError`, `AfdGapError`). The marker only moves in the transaction that saves the batch's punches, so a refused batch saves nothing.
- The punches before the start date are left out. The NSRs already saved are skipped.
- The company data the device sends is saved in `devices_credentials.device_company`, which the company synchronization compares without reaching the device.
- The `overdue-synchronization` pending item warns after `OVERDUE_SYNCHRONIZATION_HOURS` (6) without a successful run, and `/registros-de-ponto` shows the last one, with its error when it failed. Both read only the origins of the agent (`DEVICE_SYNCHRONIZATION_ORIGINS`), since a file says nothing of it; the history shows every run.

## Users from the device

- `receiveDevice` creates the new device users as `registered`, updates the saved ones by PIS (never their status) and creates the employees' accounts (see [access](./access.md)). The device data overwrites the name, the PIS, the CPF and the registration until the employee is sent to the device (see [employees](./employees.md)).
- The device lists only the users registered on it, so an AFD punch whose PIS no saved user has belongs to someone removed before the first synchronization (#30). The employer must keep the records of former employees, so `receiveRecords` saves them with a user of their own: `dismissed`, without a dismissal date, CPF or account, named after the last employee record (type 5) of that PIS in the AFD. A PIS without one gets a placeholder name (`getPlaceholderName`), which the `unnamed-user` pending item points out with the date of the last punch; its link is "Ver" even for an editor, since the name only changes if the person is registered on the device again.
- `/registros-de-ponto` lists the inactive employees last, marked in the select, so it opens on an active one.
- The punches of an employee discarded after the retention period are skipped (see [employees](./employees.md#record-retention-170)).

## Devices of a company (#208)

- The NSR restarts on a new device, so the company keeps every device it used (`devices`), each with its serial number, its marker and its punches (`punch_records.device_id`), and `devices_credentials.device_id` points to the current one. The NSR is unique per device.
- `start` reads from the marker of the current device, since the agent only says which device it reached afterwards. `receiveDevice` resolves it by the serial number and saves it on the run: the first device of the company (or one saved before #208 without the number) takes the number, and another number is saved in `devices_credentials.pending_serial_number` and fails the run (`DeviceSwapPendingError`), a swap or a wrong IP that only the editor tells apart.
- The synchronization card shows the devices and the pending one, and the `device-swap` pending item points to it. Confirming the swap makes it the current device, saved when it is new or taken back with its marker when the company used it before, and marks the others `replaced_at`; it is refused while a run is running. Rejecting it clears the pending number.
- The AEJ writes a record 02 per device with punches in the period (see [time sheet](./time-sheet.md)).

## AFD file import (#207)

- When the agent can't reach the device, "Importar AFD" imports an AFD `.txt`. The AFD names no device, so the dialog lists the serial numbers of the company's devices (read again on opening, since the agent may save one after the page loads) and the editor types the one of the file, as GitHub asks for the name of a repository before removing it. The NSR and the marker only mean something within one device, so a number of no device of the company and a company whose agent never saved one are refused.
- The browser checks the file (the records, with the header before them and the trailer and the signature after them, `InvalidAfdFileError` with the line) and sends only the records in batches, so a file over the 4.5 MB body limit arrives. The server checks each line again and the sequence across the batches like a period, and fails a file without records.
- The marker only moves when the file holds the marker's record (`findFileMarker`).

## Flows of the model

- `synchronizationModel` holds the flows: `synchronizeCompany`, the agent's steps (`start`, `receiveDevice`, `receiveRecords`, `finish`, `fail`), `synchronize` (the button's run without Ably), the AFD file and `importFile` (the migration report, see [report import](./report-import.md)).
