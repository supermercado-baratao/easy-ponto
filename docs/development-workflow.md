# Development workflow

How work goes from an idea to a merged change. Most steps are backed by something in the repository (issue template, git hooks, CI and the rules in `AGENTS.md`). The pull request format, the merge method and closing the issue from the pull request (sections 8 and 9) are conventions defined here.

```mermaid
flowchart LR
  A[Plan with grill-me] --> B[Create issues]
  B --> C[Pick an issue]
  C --> D[Create a branch]
  D --> E[Implement and test]
  E --> F[Commit]
  F --> G[Push]
  G --> H[Pull request and CI]
  H --> I[Merge closes the issue]
```

## 1. Plan with `grill-me`

Before creating tasks, run the `/grill-me` skill (a user-level skill, not shipped with this repository) and describe the feature, page or decision to plan. It interviews you one question at a time, walks down each branch of the decision tree, gives a recommended answer for every question and explores the codebase instead of asking whenever the code can answer.

The output of that session is a set of decisions. Turn them into tasks, each one small enough to fit in a single pull request.

## 2. Create the issues

Create each task from the **Tarefa** template (`.github/ISSUE_TEMPLATE/task.md`), in the GitHub UI or with `gh issue create`. Issues are written in Portuguese (see Language in [`AGENTS.md`](../AGENTS.md)), so the template sections are too:

| Section  | What goes in it                                                                                                                                                      |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Contexto | Why the task exists and the current state. Describe the problem, not the solution.                                                                                   |
| Tarefas  | A checklist with one verifiable deliverable per item. Use `code` for routes, files and components. Ask only for tests of our own logic (see Testing in `AGENTS.md`). |
| Notas    | Optional. Decisions already made, what is **not** part of the issue and which issues it depends on (`Depende da #N`). Remove if empty.                               |

Then:

- Write the title as a short summary in Portuguese, for example `Página de registros de ponto`.
- Never write real employee data (names, PIS, CPF) in an issue, even to describe a bug.
- Record dependencies in Notas, so the order of work is explicit.

## 3. Pick an issue

Take the next open issue whose dependencies (the `Depende da #N` lines in Notas) are already closed. Read the whole issue, including Notas, before starting.

When an AI agent picks the issue, it presents a summary of the plan (branch, steps, files and open decisions) and waits for explicit approval before changing anything (see Task Rules in [`AGENTS.md`](../AGENTS.md)).

## 4. Create a branch

Never work on `main`. Branch names follow `<scope>/<title>#<issue>`, or `<scope>(<target>)/<title>#<issue>` for very specific work (see Branch Rules in [`AGENTS.md`](../AGENTS.md)). Quote the name, since `(` and `#` are special characters in shells:

```bash
git switch main && git pull
git switch -c 'feat/punch-records-page#12'
```

## 5. Implement and test

- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next.js code: this version has breaking changes.
- Use the Context7 MCP for the documentation of any other library, framework or CLI.
- Adding a shadcn/ui or shared component? Use the `new-component` skill.
- Designing or reshaping UI? Use the `frontend-design` skill, keeping the shadcn tokens and Tailwind's default palette as they come (see Styling & UI in [`AGENTS.md`](../AGENTS.md)).
- After changing anything under `src/app/components`, `src/app/(pages)` or `src/app/styles`, run the `ui-reviewer` subagent.
- Install dependencies with `pnpm add -E <pkg>` (or `pnpm add -D -E <pkg>`), so versions stay pinned.
- Add or update tests alongside the code: unit tests as `src/**/*.test.{ts,tsx}` (Vitest), integration tests in `src/tests/integration`, calling the models against the test database (Vitest), and end-to-end tests in `src/tests/e2e` (Playwright). The external tests (`src/tests/external`) use the real device: run `pnpm test:external` only when nothing else can check the change. Test only our own logic (see Testing in [`AGENTS.md`](../AGENTS.md)); a task asking for any other test is dropped.
- Before changing a domain, read its file in `docs/domains/` (the index is in the Domains section of [`AGENTS.md`](../AGENTS.md)). Each piece of information lives in one place: a change to a domain updates its file in `docs/domains/`, and a change to a convention updates `AGENTS.md` (and the summary of the `README.md` when it covers it), in the same branch (see Documentation Rules in [`AGENTS.md`](../AGENTS.md)).
- Before committing, run the `review-copy` skill on the diff to review naming, comments, test descriptions and UI copy.

Check locally before committing:

```bash
pnpm type-check && pnpm eslint:check && pnpm prettier:check && pnpm test && pnpm test:integration && pnpm test:e2e
```

The private pages need a signed-in account: on an empty database, `/entrar` leads to `/configuracao-inicial`, which creates the company and its first admin (see the `README.md`).

## 6. Commit

Follow the Commit Rules in [`AGENTS.md`](../AGENTS.md): English, imperative, lowercase, with a body and an `Issue: #<number>` line. Type the plain prefix (`feat: ...`) and the `commit-msg` hook adds the emoji.

- Keep each commit a single logical change.
- Body lines are limited to 100 characters by `commitlint`; a longer line rejects the commit.
- `pre-commit` runs `lint-staged` (ESLint, Prettier and the unit tests related to the staged files).
- Stage only the files that belong to the change.

## 7. Push

```bash
git push -u origin 'feat/punch-records-page#12'
```

`pre-push` runs `pnpm type-check`, and the push is rejected if it fails. The integration and end-to-end tests need the services and take minutes, so only CI runs them: run them locally before committing (section 5).

## 8. Open the pull request

Open a pull request against `main` (`gh pr create` or the GitHub UI):

- **Title:** a short summary of the change.
- **Body:** a `Summary` (what changed and why), a `Test plan` (what was checked, including what was not run on purpose, such as `pnpm test:external`) and `Closes #<issue>` so that merging closes the issue.
- **CI** (`.github/workflows/ci.yml`) runs commitlint over the PR's commits, type-check, ESLint, Prettier and the unit, integration and end-to-end tests. Everything must be green.

## 9. Merge and close

1. In the issue, tick every completed checklist item (`- [x]`). Do not close an issue with unchecked items unless they were dropped or moved, and say so in a comment.
2. Merge with **Create a merge commit** (or **Rebase and merge**). Both keep every commit of the pull request as it was linted by CI. The merge commit itself (`Merge pull request #...`) is created on `main` after CI runs, so it is never checked by `commitlint` and does not need to follow the Commit Rules.
3. Delete the branch, then update the local `main`:

   ```bash
   git switch main && git pull
   git branch -d 'feat/punch-records-page#12'
   ```

4. Confirm the issue is closed as completed.

## Changes without an issue

Documentation or workflow changes that have no issue also have no branch name to follow. Commit them to `main` only when that was agreed explicitly. CI only runs on pull requests, so the git hooks are the only gate for these.
