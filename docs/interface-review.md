# Interface review

An assisted review of the interface: a person follows [`guias/tutorial.md`](../guias/tutorial.md) in a browser that records what happens, and an AI agent analyzes one step at a time. The steps are the items of the checklist of the review's issue (#361), so any session knows where it stopped.

## Rules

- One step per session, so the context stays small. Between steps, the session is cleared.
- During the review, no code of the app changes and no other issue is created: the findings are only recorded. The exception is a defect that blocks a step.
- Everything runs on the local `easy_ponto_review` database, with the anonymized company. Never record a real company: the screenshots would hold its data.
- Recordings stay in the git-ignored `.ux-review/`. Only the text of the report goes to the issue, since the repository is public.

## Commands

The tutorial has the setup, step by step. In short:

| Command                     | What it does                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------- |
| `pnpm review:reset --empty` | Recreates the review database empty (without `--empty`, with the company ready to use) |
| `pnpm review:report`        | Writes the example report of the previous system, `.ux-review/pontofinal-exemplo.xls`  |
| `pnpm review:clock`         | Runs the simulated clock on `127.0.0.1:443`, through Docker                            |
| `pnpm review:start`         | Builds the app and serves it on port `3003`                                            |
| `pnpm review:record <step>` | Opens the recorded browser, for the step's name in the tutorial                        |

The review runs on `review:start`, not on `review:dev`: `next dev` compiles each route on its first visit, which falsifies the times, and grew to over 4 GB of memory after some 35 pages. Use `review:dev` to work on a change.

## Analyzing a step

1. Read the issue and find the first unchecked step, then its section in the tutorial. Don't reread the earlier reports, only the "Padrões" of the issue.
2. Once the person closes the browser, read `summary.md` in the latest folder of `.ux-review/recordings/`, then `events.jsonl` where something stands out, and only the relevant screenshots.
3. Ask what the recording can't tell, in at most three questions.
4. Post the report as a comment on the issue, in Portuguese, after the person agrees with it.
5. Tick the step and add to "Padrões" the problems that repeat.

What to look for:

- **Feedback:** an action with no visible reaction in 100 ms, or over 1 s without a loading state. A link that only changes the search params is a known case.
- **Text:** what the person didn't read, or read twice. Quote it and suggest a cut, keeping the legal warnings.
- **Information:** what is on the screen and wasn't used in the task.
- **Path:** wrong clicks, going back, hesitation, and steps the person needed the tutorial for.
- **Errors:** failed requests, console errors and messages that don't say what to do.

### Report format

```markdown
## 01-criar-conta

**Resumo:** o que a pessoa tentou fazer e como foi, em duas frases.

| Gravidade | Tela | Problema | Evidência | Sugestão |
| --------- | ---- | -------- | --------- | -------- |

**Textos a cortar:** o texto atual e a proposta.

**O que funcionou:** o que não deve mudar.
```

The severity is `alta` (blocks or misleads), `média` (delays) or `baixa` (annoys).

## After the last step

1. Consolidate the "Padrões" and agree on the interface rules with the `grill-me` skill.
2. Record the rules in `AGENTS.md`.
3. Create one issue per area. The immediate feedback comes first, and `/solicitacoes` is the pilot screen.
4. Change the screens with the `impeccable` skill, keeping the shadcn tokens, and follow the same steps again to compare.
