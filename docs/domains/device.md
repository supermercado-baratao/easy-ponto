# Device: time clock adapters and commands

Code: `src/models/device/`, `src/models/device-credentials/`, `src/models/device-session/`, `src/models/device-command/`, `blocks/device-command/`, the "Relógio de ponto" dialog of `/funcionarios` and `/configuracoes/relogio`.

## Adapters

- Easy Ponto is sold to companies with other time clocks, so each device model is an adapter behind `TDeviceAdapter` (`src/models/device/types.ts`): `loadCompany`, `loadUsers`, `loadAfd`, `saveUser`, `removeUser`, `saveCompany` and `setDatetime`. The adapters return normalized data: every document as a string with all its digits, the PIS with the 12 of the AFD.
- The type of the employer's document (`tipoDoc`) follows the device and Portaria 671: 1 for a CNPJ and 2 for a CPF (`DOCUMENT_TYPES`). Until #270 the form saved 0 for a CPF, which a migration turned into 2.
- The AFD is the file of Portaria 671, which every REP exports, so its parsing is shared (`synchronization/_utils/afd.ts`), not per adapter.
- The device model is saved with the credentials (`devices_credentials.model`, picked in `/configuracoes/relogio`). `deviceModel.connect(credentials)` returns its adapter on the server, with the session saved in `devices_sessions`, and throws `DeviceNotConfiguredError` without credentials. A flow that makes several calls reuses one adapter, so they share a session. The agent builds the adapter without the database (`createDeviceAdapter`), keeping the session in memory.
- Each adapter turns its failures into the errors of `src/models/device/errors.ts` (wrong login or password, unreachable, too slow, unexpected response) and sets a `timeout` on its requests.
- To add a device: write the adapter in `src/models/device/adapters/<vendor>/` (the API, the raw types and the mappers stay there), add the model to `DEVICE_MODELS` and `DEVICE_MODEL_LABELS` (`src/models/device/utils.ts`) and register its factory in `ADAPTERS` (`src/models/device/adapters.ts`). Adapters are written only when a company needs them; today there is only `control-id-idclass`.

## Control iD iDClass

- It answers over HTTPS with a self-signed certificate and non-standard HTTP, so `createApiInstance` turns off `rejectUnauthorized` and enables `insecureHTTPParser`.
- Requests send `mode=671` (the AFD of Portaria 671), except the user commands (`add_users`, `update_users`, `remove_users` and `load_users` with `users_pis`) and `edit_company`, built by `toUrlWithoutMode`: with it the user commands would take the CPF, while this device's AFD and `load_users` identify the employee by the PIS, and the documentation of `edit_company` has no `mode`. Whether `edit_company` accepts it is still to be checked on the device in production.
- The user and employer commands answer nothing, so `saveUser`, `removeUser` and `saveCompany` read the record back and throw `DeviceUserNotSavedError`, `DeviceUserNotRemovedError` or `DeviceCompanyNotSavedError`.
- `edit_company` takes the CPF and the CEI as numbers (a company without a CEI sends 0; under Portaria 671 the field holds the CAEPF or the CNO) and the CPF/CNPJ as a string, so it keeps its leading zeros. The device keeps a single employer, which can't be removed.
- The session token is reused while the device accepts it, and the users are read in pages of 100. The device returns the documents as numbers, so the mappers pad them with the zeros it drops.
- `loadSerialNumber` reads the manufacturing number of the REP (`get_about`), which the AEJ names (see [synchronization](./synchronization.md) for the devices of a company).

## Device commands (#231)

- The commands are what the editors send to the device through the agent: `save-user` ("Enviar para o relógio" in `/funcionarios`), `remove-user` ("Remover do relógio", with a confirmation, since it also erases the biometrics), `save-company` ("Enviar para o relógio" in `/configuracoes/empresa`, #270) and `set-datetime` ("Acertar data e hora do relógio" in `/configuracoes/relogio`). The biometrics are still enrolled on the device.
- A new device has no employer, and the company data can be typed in the form, so the company goes both ways: "Trazer do relógio" reads it from the copy of the last synchronization and `save-company` writes it. The command sends the saved company, never what the form still holds, and refuses one without the document type or the CPF/CNPJ.
- Each command is a row of `device_commands` with its status (`pending`, `running`, `succeeded`, `failed`), the error and the requester (`requested_by_id` without a foreign key and `requested_by_name`, a copy). The employee is cascaded by the discard of #170.
- A removal copies the PIS when it is asked, while a registration reads the employee, and `save-company` the company, when the agent takes it, so a change saved after the request still reaches the device. The company goes as the device returns it (only the digits of the documents, 0 for a missing CEI) and is kept on the command (`device_commands.company`): when the command succeeds, it becomes the device's copy (`devices_credentials.device_company`), so "Trazer do relógio" shows no difference before the next synchronization. The date and time is the store's when the agent runs it, never the one of the request.
- A request for the same command of the same employee while one is `pending` returns it. The request refuses a company without the device (`DeviceNotConfiguredError`) and sending a dismissed employee.
- The request publishes `DEVICE_COMMANDS_EVENT` on the company's Ably channel with no data (LGPD), ignoring a failure. The agent takes the pending commands with the company's token (`POST /api/device-commands`, `claim`, a single update, so two readers never take the same one) when it starts, when Ably notifies it and on each interval, runs them one by one (one that fails doesn't stop the others) and answers each (`POST /api/device-commands/[id]/result`). The agent runs the commands and the synchronization in turns (`withDevice`), since they share the device session.
- Without `ABLY_API_KEY` (local development, the tests), the request runs the commands on the server, like the synchronization.
- A command `running` for more than `STALE_DEVICE_COMMAND_MINUTES` fails when the commands are read again.
- A `save-user` that succeeds sets `users.on_device`, a `remove-user` clears it, and the synchronization sets it for the users the device lists and clears it for the others. The `dismissed-on-device` pending item points out a dismissed employee still on the device, and saving a dismissal of one asks, in a toast, to remove them.
- The dialog and the card follow an open command by polling (`useDeviceCommand`, every `DEVICE_COMMAND_POLL_INTERVAL_SECONDS`).
