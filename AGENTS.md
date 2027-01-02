<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Project Conventions

### Scope

This is **Easy Ponto**, the timekeeping system of Supermercado Baratão, sold to other companies too. It reads the company, the employees and the punch records from the time clock (a Control iD iDClass, called the device in the code) through a synchronization agent at the store, and sends it the employees and the date and time. The Secullum report import is a migration aid, not part of the regular flow.

The stack: Postgres through **Drizzle ORM** (`drizzle-orm` and `drizzle-kit`, 1.0 release candidates, with the `pg` driver), Server Components and Server Actions, **better-auth** with the `organization` plugin (the company is the organization), and **shadcn/ui** on Base UI for the interface.

Easy Ponto is multi-company: each account sees only the data of the active company. Roles: `owner` and `admin` edit, `viewer` only sees, `employee` only reaches `/meu-ponto` (see [`docs/domains/access.md`](./docs/domains/access.md)).

### Domains

Each domain's business rules, legal bases and the reasons behind its decisions are in `docs/domains/`. **Read the file of a domain before changing it**, and update it in the same branch.

| File                                                          | Code and pages                                                                                                                       |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [`access.md`](./docs/domains/access.md)                       | `infra/auth.ts`, `entry/session.ts`, `account`, `member`, `company`, `platform`; `(auth)`, `(platform)`, `/membros`, `/meu-ponto`    |
| [`device.md`](./docs/domains/device.md)                       | `device`, `device-command`; `blocks/device-command/`                                                                                 |
| [`synchronization.md`](./docs/domains/synchronization.md)     | `src/agent/`, `synchronization`, `synchronization-token`, `app/api/synchronizations/`, `infra/realtime.ts`                           |
| [`report-import.md`](./docs/domains/report-import.md)         | `time-card-report`, `synchronization/_utils/report.ts` and `shift-pattern.ts`; `/configuracoes/importacao`                           |
| [`punch-records.md`](./docs/domains/punch-records.md)         | `punch-record`, `punch-reason`; `/registros-de-ponto`, `/motivos-de-batida`, `blocks/punch-records-table.tsx`, `blocks/day-actions/` |
| [`journey.md`](./docs/domains/journey.md)                     | `journey`, `schedule-acceptance`, `exception-absence`, `ungranted-break`, `nursing-break-period`                                     |
| [`journey-settings.md`](./docs/domains/journey-settings.md)   | `journey-rules`, `journey-regime`; `/configuracoes/regras-da-jornada`, `/adicionais`, `/regime`                                      |
| [`hours-bank.md`](./docs/domains/hours-bank.md)               | `hours-bank`, `salary-absence`; `/relatorio-de-horas`, the bank statement                                                            |
| [`employees.md`](./docs/domains/employees.md)                 | `user`, `contract-limit`, `user-group`, `job-function`, `employee-list`, `record-retention`; `/funcionarios`, `/grupos`, `/funcoes`  |
| [`shift-patterns.md`](./docs/domains/shift-patterns.md)       | `shift-pattern`, `shift-assignment`, `absence`, `workload-calendar`; `/escalas`, `/calendario`, `/expedientes`                       |
| [`rest-rules.md`](./docs/domains/rest-rules.md)               | `rest-rule`, `rest-restriction`, `schedule-report`; `/regras-de-folga`, `/relatorio-da-escala`                                       |
| [`holidays.md`](./docs/domains/holidays.md)                   | `holiday`; `/feriados`                                                                                                               |
| [`justifications.md`](./docs/domains/justifications.md)       | `justification`, `justification-type`; `/tipos-de-justificativa`, `blocks/bulk-justification/`                                       |
| [`vacations.md`](./docs/domains/vacations.md)                 | `vacation-plan`, `collective-vacation`; `/ferias`                                                                                    |
| [`standby.md`](./docs/domains/standby.md)                     | `standby-period`; `/sobreaviso`                                                                                                      |
| [`employee-requests.md`](./docs/domains/employee-requests.md) | `employee-request`; `/solicitacoes`, the requests of `/meu-ponto`                                                                    |
| [`time-sheet.md`](./docs/domains/time-sheet.md)               | `time-sheet`, `signing-certificate`, `time-sheet-signature`; `/espelho-de-ponto`, `/assinaturas`, `blocks/time-sheet-pdf/`           |
| [`reports.md`](./docs/domains/reports.md)                     | `period-totals`, `absenteeism`, `accounting-report`, `payroll-export`, `daily-attendance`, `break-map`; the pages of the same names  |
| [`pending-items.md`](./docs/domains/pending-items.md)         | `pending-item`; `/pendencias`                                                                                                        |
| [`audit-log.md`](./docs/domains/audit-log.md)                 | `audit-event`; `/atividades`                                                                                                         |

The bare names are folders of `src/models/`. A domain without a file (`status`, the `/status` page) has nothing beyond its code.

### Language

- **Portuguese (pt-BR):** GitHub issues (titles and bodies), the issue template, `README.md`, `guias/` and everything users see: UI copy, metadata, toasts and the `message`/`action` of the errors.
- **English:** code (identifiers and comments), test descriptions, commit messages, branch names, pull requests (title and body), `AGENTS.md`, `docs/` and the AI workflow under `.claude/`. Route segments are the exception: they are part of the UI, so they are in Portuguese (`/configuracoes`). The segments under `src/app/api/` are in English, since no user sees them.

### Package manager

- Use **pnpm** only (not npm/yarn).
- Versions are pinned exact (no `^`/`~`) for `dependencies` and `devDependencies`. Install with `pnpm add -E <pkg>` (or `pnpm add -D -E <pkg>`); never hand-edit version strings.
- `-E` only takes effect when no version is given. `pnpm add -E <pkg>@<version>` (or `@latest`) and packages already in `package.json` still get a `^`: remove the carets right after (`sed -i -E 's/"\^([0-9])/"\1/' package.json`) and run `pnpm install`.
- MCP servers (`.mcp.json`) and `package.json` scripts may use `@latest`, but still run through pnpm (`pnpm dlx`), never `npx`.
- `minimumReleaseAge` in `pnpm-workspace.yaml` keeps pnpm from resolving a version published less than 7 days ago.
- Node is pinned in `.nvmrc` (`lts/krypton`) and `engines.node` (`24.x`): keep both on the same major.
- `xlsx` comes from the SheetJS CDN, since the npm package is no longer updated.

### Project structure

- `src/app` holds frontend-only content. Server code and `src/tests` live directly under `src`. `@/*` resolves to `src/*`.
- Routes are grouped under `src/app/(pages)` by audience: `(public)` (landing page and `/status`), `(auth)` (`/entrar`, `/configuracao-inicial`, `/trocar-senha`), `(employee)` (`/meu-ponto`), `(platform)` (`/plataforma`, for the platform admin, whose layout calls `requirePlatformAdmin`) and `(private)` (the company pages, whose layout calls `requireCompany`). The `error.tsx` of `(pages)`, `(private)`, `(employee)` and `(platform)` show the error inside each area's layout, with the `digest` support matches to the server log. The root layout lives in `(pages)`, so an unmatched URL reaches `(pages)/not-found.tsx` only through the `[...unknown]` route, which calls `notFound()`.
- `src/app/components` groups components by role: `ui/` for visual building blocks (shadcn under `ui/shadcn/`, other registries under their own folder, ours under `ui/custom/` and `ui/icons/`), `blocks/` for composed pieces reused across pages, and `providers/` for context providers without UI. Shared client hooks live in `src/app/hooks` (`use-<name>.ts`), and the UI copy and helpers shared across route trees in `src/app/utils`.
- Everything lives as close as possible to where it is used: a component's Server Action, types and children sit in its folder inside the route's `_components/`. Never import a page's `_components/` from another route tree; a helper shared by a page and a Route Handler goes in `src/app/utils`.
- There are no `index.ts` barrels: import each module from its file.
- Type aliases start with `T`. The row types are in `src/infra/database/types.ts`, inferred from the schema, with `TInputData<T>` for a row without `id`/`createdAt`/`updatedAt`.
- React Compiler is enabled.

#### Layers

- Server code is layered, and imports only flow down: `app` → `entry` → `models` → `repositories` → `infra`, with `constants` as a leaf every layer may import. `no-restricted-imports` in `eslint.config.mjs` enforces the direction, and only `repositories` import the database client.
- `src/entry/` adapts Server Actions to the models (`handleFormAction`, `handleAction`) and holds the session (`session.ts`, the only place that calls `auth.api`).
- `src/models/<domain>/` holds the rules of one domain: `model.ts` (exports `<domain>Model`) and, when needed, `schema.ts` (Zod), `types.ts`, `errors.ts` and `utils.ts` (pure functions, unit tested). A domain with several internal helpers keeps them in `_utils/`. A model with an external format (the device, the report import, the payroll export) talks to it through adapters, registered in an `ADAPTERS` map.
- `src/repositories/<domain>-repository.ts` exports `<domain>Repository` with the queries of one domain.
- `src/agent/` is the synchronization agent, bundled apart, with imports restricted so it holds no database code.
- `src/infra/` holds the technical base (the database, `dayjs`, the `hh:mm` conversions, the errors, a ZIP writer, the local services and scripts), and `src/constants/` the values shared across layers.

#### Server Actions, data and downloads

- `actions.ts` with `'use server'` is only for mutations called from the client, plus the rare read a client component repeats on its own (e.g. following a run the agent started). A function a Server Component calls to read data goes in a `data.ts`.
- The only Route Handlers are the agent's (`src/app/api/synchronizations/`, `src/app/api/device-commands/`) and the downloads.
- A file the client downloads isn't a Server Action: Vercel refuses a response over 4.5 MB unless it is streamed (#205). Its Route Handler (`src/app/api/downloads/<file>/route.ts`, `POST` with the form's fields) calls `handleDownload` (`src/entry/download.ts`) with the session function and a callback, and streams the file (`204` for `null`). It answers the session's redirect with a 303 (`redirect()` answers 307 in a Route Handler, which repeats the POST), and an error with the `TActionError`, or, for a native post, with a 303 back to the page.
- The form posts to the handler natively (`method="post"` and the URL in `action` or `formAction`), so it downloads before hydration too, and `useDownload` intercepts the submit once hydrated (`requestDownload`: `fetch`, save, `showActionError`, follow a session redirect).
- A page that reads the database renders on each request: a page that reads the session is dynamic on its own, and the others' `data.ts` call `connection()` from `next/server`. Otherwise `next build` prerenders the data of the build.

#### Session and permissions

- Server Actions take the company, the employee and the actor from the session (`requireCompany`, `requireEditor`, `requireEmployee`, `requirePlatformAdmin`), never from the client. The device password and the certificate never reach a client component (#54).
- `requireCompany` redirects by throwing, so an action calls it before its `try`, and an action that redirects after a successful `handleFormAction` does it outside of it.
- Every Server Action of a private page and every page that only edits calls `requireEditor`. A page's `data.ts` returns `canEdit` and the page passes it down, so the editing controls aren't rendered for the viewer; client components reached without props use `useCanEdit()`, and a sidebar item (or sub-item) that only edits takes `editOnly`, which also keeps it out of the search (Ctrl K).

#### Dates and times

- Dates and times are stored as UTC wall-clock values: `@/infra/dayjs` exports `dayjs.utc`, so a punch at `07:27` is saved as `07:27Z`. Always build dates through it, and take the current date from `wallClockNow()` (the store's local time in São Paulo), never from `dayjs()`. A real instant (`createdAt`/`updatedAt`) is shown through `toWallClock(date)`.
- The minutes of a day count from its midnight, so a time past midnight in a night shift is above 1440.

### Database & local services

- `src/infra/compose.yml` declares `database` (port `5432`, persistent, `.env.development`) and `database-test` (port `5433`, `tmpfs`, `.env.test`), so the tests never touch the development data.
- `pnpm dev` chains `services:up` → `services:wait:database` → `migrations:up` → `next dev`. The containers keep running after `next dev` stops: use `pnpm services:stop` or `pnpm services:down`.
- `.env.development` and `.env.test` are committed and hold only local values, a local `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL` and `SETUP_TOKEN` included (production sets its own, `guias/deploy.md`). The git-ignored `.env.local` holds the credentials of the real device (`DEVICE_*`), used by the external tests and `pnpm test:mocks:create`: never put them in a committed file.
- No automated test, local migration or seed ever reaches the production database (#291). `vitest.config.mts`, `src/tests/setup.ts` and `playwright.config.ts` refuse to start unless `DATABASE_URL` is local and named `*_test`, or when a `DATABASE_URL_UNPOOLED` is set (only a hosted database has one); `clearDatabase` checks the same, the setup takes only the `DEVICE_*` keys from `.env.local`, and `drizzle.config.ts` refuses a database that isn't local outside the Vercel build (`VERCEL`).
- `pnpm remote:dev` runs `next dev` against production on port `3002` (`NEXT_DIST_DIR=.next/remote`), next to `pnpm dev`. It reads the git-ignored `.env.remote.local`, which neither Next nor the tests load on their own (`.env.local`, `.env.development.local` and `.env.production.local` all are): `DATABASE_URL` (the pooled URL of production), `BETTER_AUTH_SECRET`, optionally `SETUP_TOKEN`, and `DATABASE_URL_READONLY`. The script sets every key the app reads itself, `BETTER_AUTH_URL` on its port and an empty `ABLY_API_KEY`, so the local app never wakes the agent of the store; a device command it creates still runs on the agent's next synchronization. It refuses to start when the local migrations differ from the applied ones (name and hash, read in a `READ ONLY` transaction), since only the Vercel build migrates production. There is no `remote:start`: `next build` would load `.env.production.local`.
- `DATABASE_URL_READONLY` is the URL of a Neon role that only reads, used by the migration check and by any query outside the app (`psql`); the write URL is only used for a change approved beforehand. Create the role with the owner of the database: `CREATE ROLE easy_ponto_readonly LOGIN PASSWORD '<password>'`, `GRANT USAGE ON SCHEMA public, drizzle TO easy_ponto_readonly`, `GRANT SELECT ON ALL TABLES IN SCHEMA public, drizzle TO easy_ponto_readonly` and `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO easy_ponto_readonly`, so the tables of later migrations are readable too.
- `pnpm review:dev` runs `next dev` on port `3003` (`NEXT_DIST_DIR=.next/review`) against `easy_ponto_review`, a local database next to the development one, to review the interface. `pnpm review:reset` recreates only that database with the anonymized company of `src/tests/_mocks/company-data.json`, and with `--empty` it leaves it empty, to start from `/configuracao-inicial`.
- The interface review follows [`docs/interface-review.md`](./docs/interface-review.md) and the steps of `guias/tutorial.md`. It runs on `pnpm review:start`, a build of the app on the same port and database, with the tools of `src/tests/review/`: a simulated clock (`review:clock`), the example report (`review:report`) and the recorded browser (`review:record`). What they write goes in the git-ignored `.ux-review/`. The tutorial names screens, buttons and totals, so a change to them, or to `company-data.json`, updates it.
- The schema is in `src/infra/database/schema.ts` and the relations in `relations.ts` (`defineRelations`).
- `pnpm migrations:generate <name>` writes a migration into `src/infra/database/migrations/`; `pnpm migrations:up` applies the pending ones. `drizzle-kit` asks whether a new column is a rename, which can't be answered here: pass it in `--hints` (e.g. `--hints '[{"type":"rename","kind":"column","from":["public","<table>","<old>"],"to":["public","<table>","<new>"]}]'`). Generated migrations and snapshots are not linted or hand-edited. A data change goes in a custom migration (`pnpm exec drizzle-kit generate --custom --name <name>`), with SQL written by hand.
- The client is one per process, kept on `globalThis` outside production. Repositories use `database.query.<table>` for reads, `insert`/`update`/`delete` with `.returning()` for writes, ``database.execute(sql`...`, 'objects')`` for raw queries and `database.transaction` for writes that must succeed or fail together. A transaction can't open another one, so a write that a larger transaction reuses takes an optional `tx` and runs through `runInTransaction(tx, ...)`.
- Every query of a company's data takes the `companyId`.
- The better-auth tables (`auth_users`, `auth_sessions`, `auth_accounts`, `auth_verifications`, `members`, `invitations`) are mapped in the adapter's `schema` option. Their Drizzle keys keep better-auth's field names with snake_case columns, since the adapter looks up the fields by key.

### Production & releases

- The app runs on Vercel (`vercel.json`, functions in `gru1`) with Postgres on Neon (`sa-east-1`). Every push to `main` deploys production, and every pull request a preview with a Neon database branch of its own: without it, the build of a preview would migrate the production database. The guides of the deploy and the operations are in `guias/`, in Portuguese.
- The build applies the pending migrations once (`buildCommand`: `pnpm migrations:up && pnpm build`), since a Vercel function has no single process that starts. `drizzle.config.ts` takes `DATABASE_URL_UNPOOLED` when there is one, since Neon's pooled connection runs in transaction mode. The previous deployment serves the migrated database until the new one is live, so a migration keeps the previous version working (e.g. add a column in one release and drop the old one in the next).
- The app connects through `DATABASE_URL` (pooled), with the pool passed to `attachDatabasePool` (`@vercel/functions`).
- A preview is reached through URLs of its own, so `src/infra/auth.ts` accepts only the hosts of the deployment there, and the previews have a secret of their own.
- Vercel refuses a request body over 4.5 MB, so the Server Actions take up to `4.5mb` (`bodySizeLimit`), and the large inputs (the report import, the AFD) are limited or sent in batches.
- `.github/workflows/release.yml` publishes only the agent's image (`linux/amd64` and `linux/arm64`, with a smoke test) on a `vX.Y.Z` tag that matches the `package.json` version. On pull requests it only builds and tests it, when the agent's files change.

### Forms

- Forms are client components that call `useFormState` (new forms use `useActionState`) with a Server Action from their `actions.ts`, and render `FormCard`, `FormField` and `Select` from `src/app/components/ui/custom/form.tsx`, with the content of each action button inside `PendingContent` (`ui/custom/pending-content.tsx`): while pending, the text stays in place, transparent, under the spinner, so the button keeps its width and its accessible name.
- React resets a form after its action, even when validation fails: on an error, the action returns the typed values in `values` and the form uses them as the `defaultValue`. Passwords are never returned. The reset also takes a `Checkbox`'s input back to its mounted value while the box shows the current one (#186): one with `defaultChecked` takes the returned value as its `key`, and a controlled one has no `name` (hidden inputs send it) and takes the `key` of `useResetKey(state)`, or the first click after an error would be lost.
- `Select` mounts again when its `defaultValue` changes, which brings back the values of an error. A select whose value the client keeps in its state (a JSON field, a row of a list) passes a `resetKey` instead, or each choice would remount it and drop the focus.
- A form submit wraps the model call in `handleFormAction(model.method, state, formData)`, which turns the `FormData` into an object (a field named `<name>[]` becomes a list) and maps the errors: a `ZodError` becomes `errors` (the first message per field, in Portuguese), a `KnownError` its `message` and `action`, anything else `fatalError`. Any other action wraps its call in `handleAction(() => ...)`, which treats a `ZodError` as unexpected. The client shows any error through `showActionError(state)`, a toast. Every path logs the original error, and only a `KnownError` sends its text to the client.
- A model throws a `KnownError` (`src/infra/errors.ts`) for what the user can resolve, with the `message` and `action` in Portuguese: `ValidationError` for a broken rule and `NotFoundError` for a record missing from the company, with the internal detail (ids) as the `cause`. A domain's own errors extend them in its `errors.ts`. A plain `Error` is for what the UI never lets happen.
- Each model validates its own input with its `schema.ts`, never in the action, and persists the data Zod validated, never the raw input.
- Whatever can be created can also be edited, and every field of a form is editable, except immutable data (the `id`, the timestamps, the fields read from the AFD). What a closed hours bank period refuses is listed in [`docs/domains/hours-bank.md`](./docs/domains/hours-bank.md#closings).

### Linting & formatting

- ESLint uses flat config (`eslint.config.mjs`) with `eslint-config-next` and the plugins listed there, `@eslint/json` and `@eslint/markdown` included. `eslint-plugin-tailwindcss` reads the theme from `src/app/styles/globals.css`; classes defined in plain CSS go in the `whitelist` of `tailwindcss/no-custom-classname`.
- `@typescript-eslint/explicit-function-return-type` applies to `src/**/*.ts`, except the tests, the hooks, Route Handlers, the database client and the schema.
- The `pnpm peers check` warnings about ESLint 10 come from the plugins of `eslint-config-next`; `pnpm eslint:check` passes.
- `next lint` no longer exists: use `pnpm eslint:check`/`eslint:fix` and `pnpm prettier:check`/`prettier:fix`. `pnpm type-check` runs `next typegen` first.
- The `review-copy` skill reviews the text in the code; use it on a diff before opening a pull request.
- Prettier: single quotes, no semicolons, no trailing commas.

### Code comments

- Comments only record **why** a decision was made, ideally with a reference (docs link, issue number, upstream bug). Never explain what the code does.
- Default to no comment. Add one only for a non-obvious choice someone might "fix" by mistake. Write them in English.

### Git hooks (husky)

- `pre-commit` runs `lint-staged`: ESLint, Prettier and `vitest related --project unit` on the staged files, so a commit never needs the services.
- `commit-msg` prepends the emoji of the Commit Rules from the leading word (`feat: ...` → `✨ feat: ...`) and runs `commitlint`: type the plain word.
- `pre-push` runs `pnpm type-check`. The integration and E2E tests only run in CI.
- The `commit-msg` hook turns `fixup!` into an invalid type, so `git commit --fixup` doesn't work: use `--amend` to fix the commit you just made.

### Testing

- Unit tests: **Vitest**, project `unit`, `jsdom`, in `src/**/*.test.{ts,tsx}` next to the code. A test that needs Node APIs starts with `// @vitest-environment node`. Import `describe`/`test`/`expect`/`vi` from `vitest` (no globals).
- Integration tests: project `integration`, in `src/tests/integration/`, calling the models against `database-test` (`pnpm test:integration` starts the services and migrates first). The files run one at a time, and `clearDatabase()` refuses a database whose name doesn't end in `_test`.
- External tests: project `external`, in `src/tests/external/`, against the real device. They never run in CI or the hooks, and `pnpm test:external` runs only when nothing else can check the change.
- E2E tests: **Playwright**, in `src/tests/e2e`. The `setup` project signs in as the admin and saves the session to `playwright/.auth/`; a test without a session uses `SIGNED_OUT_STORAGE_STATE`. The `webServer` runs `next dev` on port `3001` with `NEXT_DIST_DIR=.next/e2e` against `database-test`, so it runs next to `pnpm dev`; keep the `.next/e2e` entries Next adds to `tsconfig.json`. Assertions wait up to 15s, since `next dev` compiles each route on its first request.
- `global-setup.ts` populates `database-test` with the mocked data and the admin of `MOCKED_ADMIN`. A test that needs other users or companies creates them in a company of its own. The integration and E2E tests share `database-test`: never run them at the same time.
- `src/tests/_mocks/` holds fake device data, generated by `pnpm test:mocks:create`, which replaces every PIS and name with Faker values. Real employee data (names, PIS, CPF) never goes into the repository, an issue or a pull request.
- `company-data.json` is a whole company (schedules, days off, justifications, hours bank and three months of punches), loaded by `populateDatabaseWithCompanyData`. `pnpm test:mocks:create-company` writes it from the database of `.env.remote.local`, in a `READ ONLY` transaction: the times are real, and everything that identifies someone, the health records included, is invented before it reaches the disk. The script refuses a column nobody classified and a result that holds an original name or document, so a migration that adds a column classifies it there before the next copy. Its dates are fixed, so a test passes the period instead of relying on the current date.
- `src/tests/orchestrator.ts` centralizes the setup (`clearDatabase`, `populateDatabaseWithMockedData`, `createMember`, ...), and `src/tests/_utils/` the test helpers (`mockDeviceAdapter`, so a test never reaches a device, `createTestPfx`, `TEST_ACTOR`).
- Only test logic we wrote, not library or framework behavior. Older issues may ask for tests that break this rule: skip them and list them as dropped in the closing comment. Assertions check real behavior, not the incidental state of the fixture.
- CI (`.github/workflows/ci.yml`) runs `commitlint`, `pnpm type-check`, `pnpm eslint:check`, `pnpm prettier:check`, `pnpm test`, `pnpm test:integration` and `pnpm test:e2e`.

### Styling & UI

- Tailwind CSS v4. Global styles live in `src/app/styles/globals.css`. Dark mode uses `next-themes` with the `class` attribute, following the system by default.
- Don't retint the default colors: keep the shadcn tokens (`neutral`) and Tailwind's palette as they come, and prefer the shadcn tokens for surfaces and text.
- **shadcn/ui** (style `base-nova`, icons `lucide`) is the component library: reach for a shadcn component before writing one. Add them with `pnpm shadcn:add <name>` (remove any `^` the CLI adds). Other registries go under their own folder in `ui/`.
- A link that looks like a `Button` stays a `Link` styled with `buttonVariants(...)`. A `Button` rendered as another element takes `nativeButton={false}`. A file picker is a `Button` that calls `click()` on a hidden `<input type="file">`, never a `<span>` inside a `<label>`, which the keyboard can't reach.
- A link to a guide of `guias/` is a `GuideLink` (`ui/custom/guide-link.tsx`), with the URLs in `src/app/utils/guides.ts`: they open the guide on GitHub until the help page (#198) takes them in.
- `cn` is imported directly from the `cn` package. Before wiring up a Base UI primitive, check its docs in `node_modules/@base-ui/react/docs/react/`.
- The sidebar's items live in `blocks/app-sidebar/nav-items.ts`, by group; an item with `items` opens a submenu (`SidebarMenuSub`): it has no `path` of its own and links to its first visible sub-item, while its chevron is a separate button (`SidebarMenuAction`) that only opens and closes the submenu, so the link always navigates. The closed groups are kept by `id` in the `sidebar_closed_groups` cookie, which the private layout reads so the server renders them closed: renaming a group keeps its `id`. The group of the current page always opens.
- Loading has three levels: the screen (`Loader` with `mode="screen"`), only in the `loading.tsx` of `(pages)` (the first load and a change of area); the content (`mode="content"`), in the `loading.tsx` of each area and in a filter that navigates in a transition (it covers the `SidebarInset`, or the area's wrapper, and keeps the menu); and the button (`PendingContent`), for an action. A navigation that only changes the search params doesn't show `loading.tsx`, so a filter shows the content loader from its `useTransition`, or uses `FilterButton` and `PendingLink` (`ui/custom/`), which bring it. `mode="inline"` is only for a spinner that isn't a button's text (a dialog that loads, a status). No section gets a loader of its own.
- A notice has three levels, the same in an `Alert` and in a warning inline (a table cell, a list item): information is the `default` `Alert` with the `Info` icon; a warning that lets the user go on (a legal alert, a value only an agreement allows, a missing datum) is the `warning` `Alert` (Tailwind's amber, `text-amber-700 dark:text-amber-400` inline) with `TriangleAlert`; and only a failure or something the app refuses is `destructive`. Red on a warning that doesn't block reads as an error (#284).
- A control with only an icon is an `IconButton` (or an `IconLink`, `ui/custom/icon-button.tsx`): the `tooltip` shows the action in a word or two ("Editar") on hover and on keyboard focus, which `title` never does, and the `aria-label` keeps the full name ("Editar Maria"). The close button of a dialog or sheet stays without one, since the focus lands on it when the panel opens.
- A form or a sheet that lacks a record of another page says so with `MissingRecord` (`blocks/missing-record.tsx`), linking to `getCreateHref(path)`: the page opens its create form on the `cadastrar` parameter (`useCreateSheet`). The link opens another tab, and the form refreshes on the way back, so the new record shows up without losing what was typed or the sheet that was open; a list that can lack the record sought offers the link too ("Não encontrou o grupo?"). An empty list of a page is an `EmptyList`, whose button, for whoever edits, opens the form of the header's create button.
- Dates, months and times are typed in a `FieldInput` (`ui/custom/field-input/`), never in a native `type="date"` or `type="time"`, which follow the browser's language and save a swapped day and month or an AM/PM unnoticed (#361). It shows `dd/mm/aaaa` and 24 hours, submits the ISO value and adds the button that shows a password. `FormField` uses it on its own.
- Employees mostly use a phone, so no page scrolls sideways at 390 px. A table of records is `stacked` (`narrow`, or `wide` with many columns): without room for its columns, each row becomes a card, which needs a `label` on each `TableCell` and `corner` on the one of the actions. A table that stays wide keeps its first column with `STICKY_COLUMN_CLASS_NAME` and its menu with `STICKY_ACTIONS_CLASS_NAME`.
- A sheet or a dialog with a changed form asks before a click outside or `Escape` discards it (`ui/custom/discard-guard.tsx`, already in the shadcn components). "Cancelar" and the X don't ask.
- Rare fields and repeated details go in a `Disclosure` (`ui/custom/disclosure.tsx`), with a summary of what is inside. Its closed fields are still submitted, and an error in one of them opens it.
- A help text is one sentence, only where the label doesn't say it; the legal details go in the guides.
- A success toast says what was saved (`Batida das 17:24 incluída.`). It is shown inside the action of `useActionState`, since an effect doesn't run when the refreshed page unmounts the form.
- A record created in a long list is scrolled to and highlighted (`highlightRecord`).
- A wide table scrolls inside its section (`@container`) instead of widening the layout, and a printed page hides the sidebar and the controls (`print:hidden`).
- The settings live in sub-routes of `/configuracoes`, each a sub-item of "Configurações" in the sidebar, with the paths in `src/app/utils/settings.ts`. A page under another passes `parent` to `Header`, which shows the trail instead of the heading, and lays itself out with `ui/custom/settings.tsx`: one column, titled sections and rows with the label and the explanation beside the field (`layout="row"` on `FormField` and `Select`), in place of cards.

## Development Workflow

The end-to-end flow (planning, issues, branches, commits, pull requests and closing) is described in [`docs/development-workflow.md`](./docs/development-workflow.md). Follow it for any issue.

## Branch Rules

Work for an issue is committed on a new branch, never directly on `main`. Branch names follow `<scope>/<title>#<issue>`, or `<scope>(<target>)/<title>#<issue>` when the work is very specific:

- `<scope>` is one of the semantic prefixes from the Commit Rules below, without the emoji (`feat`, `fix`, `docs`, `chore`, ...).
- `(<target>)` is optional: the page, component or other specific area the work touches (e.g. `settings`).
- `<title>` is a short, lowercase, hyphen-separated summary in English.
- `#<issue>` is the number of the associated issue.

Examples: `feat/punch-records-page#12`, `fix(settings)/company-state#11`. Parentheses and `#` are special characters in shells, so quote the branch name in commands (e.g. `git switch -c 'fix(settings)/company-state#11'`).

## Issue Rules

Before closing an issue, tick every completed checklist item (`- [x]`) in its body, e.g. with `gh issue edit <number> --body-file <file>`. Don't close an issue that still has unchecked items unless they were dropped or moved, and say so in the closing comment.

## Documentation Rules

- Each piece of information lives in one place:
  - `AGENTS.md`: the conventions that cross the domains (what to do, where things live, how to handle a given case).
  - `docs/domains/<domain>.md`: the business rules of one domain, their legal bases and the reasons behind them.
  - `docs/development-workflow.md`: the flow from an idea to a merged change.
  - `docs/interface-review.md`: how the assisted review of the interface works.
  - `README.md`: how to run the project and a summary of the conventions, in Portuguese, linking here instead of repeating.
  - `guias/`: the guides for the users.
- A change to a domain updates its file in `docs/domains/` in the same branch, and a change to a convention updates `AGENTS.md` (and the summary of the `README.md` when it covers it).
- Don't describe what the code already says (the names of functions, fields and constants, the list of a component's props): keep the rule and the "why" that prevents a likely mistaken "fix".
- Answers to the user's one-off questions stay in the conversation.

## Task Rules

Never start working on a task on your own, even when asked to move on to the next one or in auto/agentic mode. First present a summary of the plan (the issue, branch name, steps, files touched and any open decisions) and wait for explicit approval before creating the branch, installing dependencies or editing code. Read-only investigation (issues, docs, code) needs no approval.

## Commit Rules

Never run `git commit` on your own, even in auto/agentic mode. Only propose a commit message when the user asks for one, and create the commit only after explicit approval of that message.

Commit messages must be in English and follow this format:

- Use the following semantic prefixes: `🎉 init, ✨ feat, 🐛 fix, 📚 docs, 💎 style, 📦 refactor, 🚀 perf, 🚨 test, 🛠 build, ⚙️ ci, ♻️ chore, 🗑 revert`
- The message must be in the imperative mood and in lowercase.
- Write the commit body.
- Reference an associated issue by number, if it exists, using the format `Issue: #<number>`.

Example:

```text
✨ feat: add punch records page

List the punch records of the selected employee with the following features:
- Filter by period
- Show the records added by hand

Issue: #12
```
