# Access: accounts, companies and roles

Code: `src/infra/auth.ts`, `src/entry/session.ts`, `src/models/account/`, `src/models/member/`, `src/models/company/`, the `(auth)` pages, `/membros`, `/meu-ponto`.

## Companies

- Easy Ponto is multi-company: each account belongs to one or more companies and sees only the data of the active one. The top of the sidebar shows the active company and the account's role in it, and switches to another of the account's companies (`switchCompany`, the session's active organization). The company is the organization of better-auth's `organization` plugin (`companies` is its table).
- The fields of `companies` read from the device stay empty until the first import. The device credentials belong to the company (`companies.device_credentials_id`).
- There is no public sign-up. `/configuracao-inicial` creates the first company and its owner while no account exists (`accountModel.setup`), and `/entrar` leads there until then, so the page says why it appears. The setup's account becomes the first platform admin (`auth_users.is_platform_admin`).
- The setup asks for the code in `SETUP_TOKEN`: until the first account exists, anyone with the app's address reaches it, and whoever gets there first would own the company (#252). Without the variable the page says the setup is blocked and the model refuses it. The code is compared in constant time and, like a password, never travels back in the form's `values`.
- Since the form clears the code and the passwords after a failure, the failure stays in an alert above the form, saying they must be typed again, instead of a toast that goes away and leaves the next submit with empty fields (#307). A wrong code is shown under its field. On success the form confirms the account in a toast before it opens `/dashboard`.
- `/entrar` and `/configuracao-inicial` link back to the landing page, since their header only has the logo. `/trocar-senha` doesn't: the landing page sends a signed-in account back to its home, `/trocar-senha` itself while the password must change.
- Every way into the private area (the setup, the sign-in, the password change and the landing page) leads to `/dashboard`, the page the sidebar and the logo open first, even before it has content (#199). Its `data.ts` sends an editor to `/configuracoes` while the company isn't configured (`isCompanyConfigured`: the device credentials saved, the company imported from the device and the overtime bands of every day kind), and its overview lists the setup steps in order, the next one highlighted, each linking to the page that resolves it (`COMPANY_SETUP_STEP_PATHS`, also used by the pending item). A viewer stays on `/dashboard`, since `/configuracoes` only edits.

## Platform admin

- The platform admin creates the next companies and their owners (#255), in the `(platform)` pages (`/plataforma`), reached from the company menu at the top of the sidebar, which is a menu for them even with a single company. `requirePlatformAdmin` sends anyone else to their home. The flag is only set by the setup and the migration that marked the account that had already done it: no page grants it.
- The platform pages sit outside the company pages and ask for no membership. They show only each company's own fields (name, document, owner, creation date, last successful synchronization), never its timekeeping data (LGPD): the platform admin doesn't become a member of the company they create, and only sees its data if its owner adds them in `/membros`.
- The new company gets the same defaults as the setup (`getCompanyDefaults`). There is no email service, so the owner gets a temporary password to change on the first access, and an email that already has an account only gets the membership, keeping its name and password, as in `/membros`. The owner's membership goes to the new company's activity log, named after the platform admin.

## Session

- `src/entry/session.ts` is the only place that calls `auth.api`. `requireCompany` (the private pages) returns the account, the active company, its device credentials, `canEdit` and the `actor` of the activity log, and redirects to `/entrar` otherwise. It redirects by throwing, so an action calls it before its `try`.
- `requireEmployee` (the actions of `/meu-ponto`) returns the company and the employee (`users`) of the signed-in account, and redirects to `/meu-ponto` when the account has none.
- Server Actions take the company, the employee and the device credentials from the session, never from the client, and the device password never reaches a client component (#54).

## Roles

- Each member has a role in the company (`members.role`): `owner` and `admin` edit everything, `viewer` sees every private page but edits nothing, and `employee` only reaches `/meu-ponto`. An unknown role edits nothing (`canEdit`).
- Every Server Action of a private page and every page that only edits (every page under `/configuracoes`, `/membros`, `/atividades`) call `requireEditor`, which sends the viewer to `/dashboard`, so the server refuses the edit whatever the UI shows.
- A page's `data.ts` returns `canEdit` and the page passes it down, so the editing controls (and the instructions that lead to them, as in the empty states) aren't rendered for the viewer. The private layout also passes it to `PermissionsProvider` for the client components it reaches without props (`useCanEdit()`); a sidebar item that only edits takes `editOnly`.

## Members

- The owner and the admins manage the other members in `/membros`, which leaves the employees out: they are managed in `/funcionarios`.
- There is no email service, so the editor adds a member with a temporary password that must be changed on the first access. An email that already has an account (from another company) only gets the membership, keeping its name and password.
- The admin adds, changes and removes only viewers; the owner also manages the admins and transfers the ownership, becoming an admin. The owner role is never assigned, removed or changed otherwise, so the company always has exactly one owner, and no one changes their own role or removes themselves.
- Removing a member deletes only the membership and the sessions open in that company, since the account may belong to other companies.

## Employee accounts

- An employee with a valid CPF gets an account when the synchronization, the report import or `userModel.create` saves them (`accountModel.createEmployeeAccounts`). The email is derived from the CPF on the reserved `.invalid` domain, so the employee signs in with the CPF.
- The password is the default one (`getDefaultPassword`: the first five CPF digits and the last word of the name, lowercase and without accents), which must be changed on the first access (`auth_users.must_change_password`). The same CPF in another company reuses the account and its password. The admin resets an employee's password to the default one in `/funcionarios`.
- `/meu-ponto` takes the company from the active membership and the employee from the signed-in account (`users.auth_user_id`), never from the URL, so the page reads no PIS. The employee changes nothing there, only asks for changes (see [employee requests](./employee-requests.md)).
- `/meu-ponto` and `/registros-de-ponto` render the same `blocks/punch-records-table.tsx`, whose editing menu is a `renderActions` prop that only `/registros-de-ponto` passes, and only to an editor. `/meu-ponto` passes the menu of the employee requests instead.
