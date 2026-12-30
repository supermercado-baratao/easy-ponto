# Easy Ponto

Sistema de controle de ponto do Supermercado Baratão. Ele lê a empresa, os funcionários e as batidas do relógio de ponto (Control iD iDClass) e envia ao relógio os funcionários e a hora.

Hoje a loja usa o Secullum, então o Easy Ponto também importa o relatório **Cartão Ponto** exportado de lá. Essa importação existe para facilitar a migração de um sistema para o outro, não para complementar o uso diário: ela traz o que o aparelho não tem (departamento, função, data de admissão, número da folha e escala de horários), as batidas incluídas manualmente no Secullum e as desconsideradas, com os motivos, os feriados e as justificativas (férias, atestados, compensações e outras). O relatório é lido pelos rótulos dos campos e das colunas, então serve para qualquer empresa, com os campos e as colunas que ela escolher imprimir.

## Como rodar

Pré-requisitos: Node 24 (versão no `.nvmrc`), pnpm (versão no `packageManager` do `package.json`) e Docker.

```bash
pnpm install
pnpm dev
```

O `pnpm dev` sobe o Postgres, roda as migrations e inicia o servidor em [http://localhost:3000](http://localhost:3000). Os containers continuam rodando depois de encerrar o servidor: use `pnpm services:stop` para pará-los ou `pnpm services:down` para removê-los.

### Primeiro acesso

O login usa o [better-auth](https://www.better-auth.com/), e cada conta pertence a uma ou mais empresas. Não há cadastro público:

1. Com o `pnpm dev` rodando, abra [http://localhost:3000/entrar](http://localhost:3000/entrar). Enquanto não existe nenhuma conta, o app leva para `/configuracao-inicial`, onde você cadastra a primeira empresa e a conta de quem a administra (e-mail e senha). Essa conta é a do administrador da plataforma, que cadastra as próximas empresas e os proprietários delas em `/plataforma`, pelo menu de empresas, sem ver os dados de ponto delas.
2. Siga os passos da visão geral de `/configuracoes`: cadastre o relógio de ponto (modelo, IP, login e senha) em `/configuracoes/relogio`, traga os dados da empresa do relógio em `/configuracoes/empresa` e informe os adicionais de hora extra de cada tipo de dia em `/configuracoes/adicionais`. Enquanto isso não for feito, o app leva quem administra a empresa para a visão geral.
3. Ao sincronizar, cada funcionário com um CPF válido ganha uma conta. Ele entra pela aba CPF de `/entrar` com a senha padrão: os cinco primeiros dígitos do CPF seguidos do último nome, em minúsculas e sem acentos (`Maria Aparecida Souza`, CPF `123.456.789-10` → `12345souza`). No primeiro acesso, o app pede uma senha nova. Se o funcionário esquecer a senha, o administrador a redefine para a senha padrão em `/funcionarios`.

Cada conta tem um papel na empresa: o proprietário e o administrador editam tudo, o visualizador consulta todas as páginas sem editar nada e o funcionário só acessa `/meu-ponto`, onde consulta, sem editar, os próprios registros de ponto e a jornada de cada dia do mês, com os totais do mês, baixa o espelho do mês e o extrato do banco de horas dos períodos fechados, responde se concorda com o espelho dos meses que o RH envia para assinatura e pede a inclusão de uma batida, a justificativa de uma ausência ou a troca de uma folga, que o RH aprova ou recusa em `/solicitacoes`. Em `/membros`, o proprietário e o administrador dão acesso a outras pessoas com uma senha temporária, que precisa ser trocada no primeiro acesso: o administrador gerencia os visualizadores, e só o proprietário gerencia os administradores e transfere a propriedade. Os funcionários são geridos em `/funcionarios`.

O servidor lê a empresa ativa e as credenciais do relógio pela sessão, e a senha do relógio nunca vai para o navegador. O `.env.development` já traz um `BETTER_AUTH_SECRET` local e o código da configuração inicial (`SETUP_TOKEN`). Como a migração deste login exige um banco vazio, recrie o banco de desenvolvimento (`docker compose -f src/infra/compose.yml down -v` e `pnpm dev`) se ele for de uma versão anterior.

### Relógio de ponto

As credenciais do aparelho real usadas pelos testes externos e pelo `pnpm test:mocks:create` também ficam no `.env.local`: `DEVICE_IP`, `DEVICE_LOGIN`, `DEVICE_PASSWORD` e `DEVICE_SESSION_TOKEN`. Nunca coloque essas credenciais nem dados reais de funcionários (nomes, PIS, CPF) em arquivos commitados, issues ou pull requests.

### Conhecer o app

O [tutorial](./guias/tutorial.md) percorre o app do zero, com uma empresa fictícia e um relógio simulado. A revisão da interface segue as mesmas etapas, como descrito em [`docs/interface-review.md`](./docs/interface-review.md).

## Scripts

| Script                                      | O que faz                                                                                      |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `pnpm dev`                                  | Sobe o banco, roda as migrations e inicia o servidor                                           |
| `pnpm build` / `pnpm start`                 | Gera e serve o build de produção                                                               |
| `pnpm remote:dev`                           | Roda o app na porta `3002` contra o banco de produção, com o `.env.remote.local`               |
| `pnpm review:dev`                           | Roda o app na porta `3003` contra o banco local `easy_ponto_review`, para revisar a interface  |
| `pnpm review:reset`                         | Recria o banco `easy_ponto_review` com a empresa anonimizada, ou vazio com `--empty`           |
| `pnpm review:start`                         | Compila o app e o serve na porta `3003`, no mesmo banco do `review:dev`, para o tutorial       |
| `pnpm review:clock`                         | Liga um relógio de ponto simulado em `127.0.0.1`, com os dados fictícios                       |
| `pnpm review:report`                        | Gera o relatório de exemplo da importação, em `.ux-review/`                                    |
| `pnpm review:record <etapa>`                | Abre o navegador que grava uma etapa do tutorial                                               |
| `pnpm test` / `pnpm test:watch`             | Roda os testes unitários (uma vez ou em modo watch)                                            |
| `pnpm test:integration`                     | Sobe os bancos, roda as migrations no de testes e roda os testes de integração                 |
| `pnpm test:external`                        | Roda os testes que usam o relógio de ponto real (fora do CI)                                   |
| `pnpm test:e2e` / `pnpm test:e2e:ui`        | Roda os testes end-to-end (ou na interface do Playwright)                                      |
| `pnpm test:mocks:create`                    | Gera os dados falsos de `src/tests/_mocks` a partir do aparelho real                           |
| `pnpm test:mocks:create-company`            | Gera a empresa anonimizada de `src/tests/_mocks` a partir do banco de produção, só com leitura |
| `pnpm agent:dev`                            | Roda o agente de sincronização com o `.env.agent.local`                                        |
| `pnpm agent:build`                          | Gera o agente de sincronização num único arquivo, em `dist/agent/main.cjs`                     |
| `pnpm services:up` / `stop` / `down`        | Sobe, para ou remove os containers                                                             |
| `pnpm migrations:generate <nome>`           | Gera uma migration a partir de `src/infra/database/schema.ts`                                  |
| `pnpm migrations:up`                        | Roda as migrations pendentes no banco local                                                    |
| `pnpm eslint:check` / `pnpm eslint:fix`     | Verifica (e corrige) com ESLint                                                                |
| `pnpm prettier:check` / `pnpm prettier:fix` | Verifica (e reescreve) a formatação                                                            |
| `pnpm type-check`                           | Gera os tipos das rotas e roda o `tsc --noEmit`                                                |
| `pnpm shadcn:add <componente>`              | Adiciona um componente do shadcn/ui                                                            |

## Convenções do projeto

As convenções completas estão no [`AGENTS.md`](./AGENTS.md), as regras de cada domínio em [`docs/domains/`](./docs/domains/), e o fluxo do planejamento ao merge está em [`docs/development-workflow.md`](./docs/development-workflow.md). Os destaques estão abaixo.

### Idioma

- Issues, template de issue, este README e tudo que o usuário vê (interface, rotas, toasts e mensagens de erro) ficam em português.
- Código, comentários, descrições de testes, commits, branches, pull requests, `AGENTS.md` e `docs/` ficam em inglês.

### Arquitetura

- O código do servidor é dividido em camadas, e os imports só descem: `app` → `entry` → `models` → `repositories` → `infra`, com `constants` disponível para todas, sem importar nenhuma delas. O ESLint garante essa direção, e só os repositories acessam o cliente do banco.
- `models/` guarda as regras de negócio de cada domínio (inclusive a comunicação com o relógio de ponto, em `models/device`, com um adaptador para cada modelo de relógio), `repositories/` as queries, `entry/` a adaptação das Server Actions aos models e `infra/` a base técnica (banco, datas e erros).
- As regras de negócio de cada domínio (sincronização, jornada, banco de horas, escalas, férias, documentos e os demais), com as bases legais e os porquês, estão em [`docs/domains/`](./docs/domains/), em inglês. O índice que liga cada pasta de `src/models/` e cada página ao seu arquivo está no [`AGENTS.md`](./AGENTS.md).
- O relógio, os relatórios da migração e a exportação para a folha têm um adaptador por modelo ou sistema, para atender empresas com outros relógios e outros sistemas.
- Datas e horários são salvos em UTC com o horário local (`07:27` vira `07:27Z`), sempre pelo `dayjs` de `@/infra/dayjs`. A data atual vem de `wallClockNow()`, no horário de São Paulo, e um instante real (como o `createdAt` de um registro) é mostrado pelo `toWallClock()`.
- `actions.ts` com `'use server'` é só para mutações chamadas pelo cliente; dados lidos por uma Server Component vêm de um `data.ts`. Os arquivos baixados (o espelho, o AEJ, a planilha da contabilidade e a exportação antes do descarte) vêm de Route Handlers em `src/app/api/downloads/`, que enviam o arquivo em streaming, já que a Vercel recusa uma resposta acima de 4,5 MB sem streaming. O formulário envia os campos direto para a rota, então baixa o arquivo mesmo antes da hidratação, e o `useDownload` mostra os erros num toast. As páginas que leem o banco renderizam a cada requisição.
- Os formulários usam `useFormState` (os novos usam `useActionState`, o nome atual no React 19) com Server Actions que chamam o `handleFormAction()`: os erros do Zod viram mensagens nos campos, os erros conhecidos (`KnownError`, como `ValidationError` e os erros do relógio de ponto) viram um toast com a mensagem e o que fazer, e os inesperados viram um toast genérico, sem expor detalhes internos. As actions que não são envio de formulário usam o `handleAction()`, com o mesmo tratamento. Depois de um erro, a action devolve os valores digitados (menos as senhas), porque o React limpa o formulário ao fim da action.
- Todo registro que pode ser cadastrado também pode ser editado, e todos os campos do formulário são editáveis, menos os dados imutáveis (como os que vêm do AFD).

### Interface

- shadcn/ui (sobre Base UI) e Tailwind CSS v4, com o tema do shadcn e a paleta do Tailwind como vêm. Componentes novos entram com `pnpm shadcn:add <componente>`. Um aviso é informação (neutro), aviso que deixa seguir (âmbar) ou falha e bloqueio (vermelho), conforme o [`AGENTS.md`](./AGENTS.md#styling--ui), onde também estão a dica dos botões só com ícone e o aviso do cadastro que falta.
- Componentes compartilhados ficam em `src/app/components`, hooks compartilhados do cliente em `src/app/hooks` e textos e helpers da interface usados por mais de uma rota (como os rótulos de situação e dos dias da semana) em `src/app/utils`.
- Um seletor de arquivo é um `Button` que abre um `<input type="file">` escondido, para ser acessível pelo teclado.
- O dark mode usa o `next-themes`: segue o sistema por padrão e pode ser trocado no cabeçalho das páginas sem o menu lateral e, nas demais, no menu da conta, no rodapé do menu.
- Os itens do menu lateral ficam em `src/app/components/blocks/app-sidebar/nav-items.ts`, por grupo. Os grupos se recolhem, e o "Buscar" (Ctrl K) leva a qualquer página que a conta pode ver.

### Banco de dados

- Postgres com Drizzle ORM. O schema fica em `src/infra/database/schema.ts`, e as migrations são geradas a partir dele em `src/infra/database/migrations`.
- Os testes usam outro container (`database-test`, porta `5433`, em memória), com o `.env.test`, então nunca mexem nos dados de desenvolvimento.
- Os testes, as migrations locais e o `clearDatabase` se recusam a rodar num banco que não seja local, então nunca alcançam o de produção. Para consultar os dados reais, o `pnpm remote:dev` lê as credenciais de produção do `.env.remote.local`, que nem o Next nem os testes carregam sozinhos, e só inicia quando as migrations locais são as mesmas aplicadas em produção. Como montar o arquivo e o usuário só de leitura do Neon está no [`AGENTS.md`](./AGENTS.md).

### Produção

- O app roda na Vercel (`vercel.json`, funções em São Paulo), com o banco no Neon, e cada mudança na `main` vai para produção. Cada pull request ganha um preview, com um branch do banco só dele pela integração do Neon. O agente de sincronização roda na loja com o `compose.agent.yaml`. Os guias de [deploy](./guias/deploy.md), [instalação](./guias/instalacao.md), [agente de sincronização](./guias/agente-de-sincronizacao.md), [atualização](./guias/atualizacao.md), [backup](./guias/backup.md), [guarda dos registros](./guias/guarda-dos-registros.md), [adicionais de hora extra](./guias/adicionais-de-hora-extra.md), [regras da jornada](./guias/regras-da-jornada.md) e [regime de jornada](./guias/regime-de-jornada.md) estão em `guias/`.
- O build de cada deploy aplica as migrations pendentes (`pnpm migrations:up && pnpm build`), pela conexão direta do Neon (`DATABASE_URL_UNPOOLED`). O app usa a conexão com pool (`DATABASE_URL`).
- A Vercel recusa uma requisição acima de 4,5 MB, então o relatório importado vai até 4 MB, e o app avisa quando o arquivo passa disso.
- Para publicar uma versão do agente, atualize a `version` do `package.json` e crie a tag `vX.Y.Z` correspondente. O `.github/workflows/release.yml` gera a imagem do agente para `linux/amd64` e `linux/arm64`, testa a imagem, publica no GHCR e cria o release.

### Testes

- Vitest e Playwright. Os testes unitários ficam junto do código que testam, os de integração ficam em `src/tests/integration` e chamam os models no banco de testes, os externos ficam em `src/tests/external` e usam o aparelho real, e os end-to-end ficam em `src/tests/e2e`.
- Os testes end-to-end sobem um servidor próprio na porta `3001`, ligado ao banco de testes. O projeto `setup` do Playwright entra com o administrador criado pelo `global-setup.ts` e guarda a sessão em `playwright/.auth/`, que os outros testes reaproveitam. Dá para rodá-los com o `pnpm dev` aberto, mas não ao mesmo tempo que os de integração, que usam o mesmo banco.
- Os testes externos não rodam no CI nem nos hooks. Rode `pnpm test:external` só quando nada mais puder verificar a mudança.
- Os models que salvam uma atividade recebem o membro que fez a mudança. Nos testes, use o `TEST_ACTOR` de `src/tests/_utils/audit.ts`, um membro sem conta.
- Só testamos a lógica que escrevemos, não o comportamento de bibliotecas ou do framework.

### Git hooks e CI

- **Hooks do Husky:**
  - `pre-commit` roda o `lint-staged` (ESLint, Prettier e os testes unitários relacionados aos arquivos staged).
  - `commit-msg` adiciona o emoji do prefixo e roda o `commitlint`.
  - `pre-push` roda o type-check. Os testes de integração e end-to-end precisam dos serviços e demoram minutos, então só o CI os roda.
- **Commits** em inglês, no imperativo e em minúsculas, com prefixo semântico, por exemplo `✨ feat: add punch records page`. Basta digitar `feat: ...`, já que o hook adiciona o emoji.
- **Branches:** cada issue vai para uma branch nova chamada `<scope>/<title>#<issue>`, por exemplo `feat/punch-records-page#12`. Nada de uma issue é commitado direto na `main`.
- **Issues** são criadas pelo template **Tarefa** (`.github/ISSUE_TEMPLATE/task.md`). Marque cada item concluído antes de fechar a issue.
- **GitHub Actions** (`.github/workflows/ci.yml`) roda em todo pull request: commitlint, type-check, ESLint, Prettier e os testes unitários, de integração e end-to-end.

### Assistente de IA

- `AGENTS.md` (importado pelo `CLAUDE.md`) documenta as convenções para agentes de código, e `docs/domains/`, as regras de cada domínio, que o agente lê antes de mudar o domínio.
- `.mcp.json` configura os servidores MCP `context7` (documentação de bibliotecas) e `playwright`.
- `.claude/` tem a skill `new-component`, para adicionar componentes shadcn ou compartilhados, a skill `review-copy`, que revisa nomes, comentários, descrições de testes, textos da interface e documentação, o subagente `ui-reviewer`, que revisa semântica e acessibilidade da interface, e um `settings.json` que pede confirmação antes de todo `git commit`.

#### Chave da API do Context7

O `.mcp.json` lê a chave da variável de ambiente `CONTEXT7_API_KEY` (`"Authorization": "Bearer ${CONTEXT7_API_KEY}"`), então ela nunca vai para o repositório. O Claude Code expande a variável ao iniciar.

1. Gere uma chave no painel do [Context7](https://context7.com).
2. Defina a variável de uma destas formas:
   - **No shell (todos os projetos):** exporte-a no perfil do shell. No fish, rode `set -Ux CONTEXT7_API_KEY <sua-chave>`. No bash ou zsh, adicione `export CONTEXT7_API_KEY=<sua-chave>` ao `~/.bashrc` ou `~/.zshrc`.
   - **Só neste projeto:** adicione-a ao `.claude/settings.local.json`, que é ignorado pelo git:

     ```json
     {
       "env": {
         "CONTEXT7_API_KEY": "<sua-chave>"
       }
     }
     ```

3. Reinicie o Claude Code e rode `/mcp` para conferir se o `context7` está conectado.

Nunca coloque a chave no `.mcp.json` nem no `.claude/settings.json`, já que os dois são commitados.

## Licença

[MIT](./LICENSE)
