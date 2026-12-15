# Deploy

Este guia publica o Easy Ponto na [Vercel](https://vercel.com), com o banco no [Neon](https://neon.com). É feito uma vez, por quem mantém o Easy Ponto: as empresas só abrem o endereço do app (veja a [instalação](./instalacao.md)) e instalam o agente de sincronização na loja.

O Neon guarda os dados de todas as empresas. Por isso, nada instalado na loja tem a credencial do banco: o relógio de ponto é lido pelo [agente de sincronização](./agente-de-sincronizacao.md), que só conhece o endereço do app e o token da empresa.

## O que você precisa

- Uma conta na Vercel no plano Pro, já que o uso é comercial, com acesso ao repositório no GitHub.
- Uma conta no Neon.
- Uma conta no [Ably](https://ably.com), que avisa o agente da loja quando alguém pede uma sincronização. O plano Free (200 conexões e 6 milhões de mensagens por mês) basta para começar: cada loja usa uma conexão.

## 1. Crie o banco no Neon

No Neon, crie um projeto com o Postgres 18 na região **AWS São Paulo** (`sa-east-1`), a mesma das funções do app (`gru1`, no `vercel.json`). Assim, cada consulta não atravessa o continente.

## 2. Crie o projeto na Vercel

Importe o repositório na Vercel. Ela reconhece o Next.js, e o `vercel.json` já diz como fazer o build: aplicar as migrations pendentes (`pnpm migrations:up`) e depois gerar o app (`pnpm build`). Não sobrescreva o comando de build nas configurações do projeto.

## 3. Ligue o Neon à Vercel

Em `Integrations`, instale a integração do Neon no projeto e escolha o projeto do passo 1. Ela cria as variáveis `DATABASE_URL`, a conexão com pool, que o app usa, e `DATABASE_URL_UNPOOLED`, a conexão direta, que as migrations usam.

Ligue a opção de criar um branch do banco para cada preview. Cada preview ganha então uma cópia do banco de produção, e as migrations de um pull request são aplicadas só nela.

> [!CAUTION]
> Sem os branches dos previews, o build de um pull request aplica as migrations dele no banco de produção. Se não quiser usá-los, desligue os previews em vez de deixar o `DATABASE_URL` de produção valer para eles.

## 4. Crie as chaves do Ably

No Ably, crie um app para a produção e, em `API Keys`, uma chave com as permissões `Publish`, `Subscribe` e `Presence` só para os canais `synchronizations:*`. Crie outro app, com uma chave igual, para os previews: o banco de um preview é uma cópia do de produção, com as mesmas empresas, e no mesmo app do Ably um preview chamaria o agente das lojas.

Pelo Ably passa só o pedido de sincronização, nunca dados pessoais. A chave fica só no app: o agente recebe dele um token curto, que só escuta o canal da própria empresa.

## 5. Defina as variáveis de ambiente

Em `Settings > Environment Variables`, além das variáveis do Neon:

| Variável                       | Ambientes           | Valor                                                                                                                                                                                        |
| ------------------------------ | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`           | Production          | A chave que protege as sessões de login. Gere uma com `openssl rand -base64 32`. Sem ela, o app não deixa ninguém entrar.                                                                    |
| `BETTER_AUTH_SECRET`           | Preview             | Outra chave, gerada do mesmo jeito, para uma sessão de um preview não valer em produção.                                                                                                     |
| `BETTER_AUTH_URL`              | Production          | O endereço do app, por exemplo `https://ponto.suaempresa.com.br`. Os previews não precisam dela: o app aceita só os endereços do próprio preview.                                            |
| `SETUP_TOKEN`                  | Production, Preview | O código pedido na configuração inicial, que cria a primeira conta. Gere um com `openssl rand -base64 32`. Sem ele, a configuração inicial fica bloqueada.                                   |
| `ABLY_API_KEY`                 | Production          | A chave do app de produção do Ably. Sem ela, o botão "Sincronizar" tenta ler o relógio pelo servidor e falha, já que o relógio está na loja; o agente continua sincronizando a cada 2 horas. |
| `ABLY_API_KEY`                 | Preview             | A chave do app dos previews do Ably.                                                                                                                                                         |
| `ENABLE_EXPERIMENTAL_COREPACK` | Production, Preview | `1`, para a Vercel instalar com a versão do pnpm do `package.json` (`packageManager`).                                                                                                       |

Guarde o `BETTER_AUTH_SECRET` de produção num lugar seguro: trocá-lo encerra todas as sessões. O `SETUP_TOKEN` só serve até a primeira conta existir: depois, a configuração inicial não aparece mais, e o código pode ser removido.

## 6. Publique

Cada mudança na `main` gera um deploy de produção, e cada pull request, um preview. Faça o primeiro deploy e abra `<endereço do app>/status`: a página mostra a versão do Postgres e as conexões abertas, o que confirma que o app alcança o banco.

Depois, abra `<endereço do app>/entrar`. Enquanto não existe nenhuma conta, o app mostra a configuração inicial, que cria a primeira empresa e a sua conta com o código do `SETUP_TOKEN`. Essa conta é a do administrador da plataforma, que cadastra as próximas empresas e os proprietários delas pelo menu de empresas (veja a [instalação](./instalacao.md)).

## Limites da Vercel

- O corpo de uma requisição vai até 4,5 MB. O relatório importado em `Configurações › Importação` vai até 4 MB: o app avisa quando o arquivo passa disso, e o relatório pode ser gerado em períodos menores e importado um de cada vez. O agente envia as batidas em lotes que cabem no limite.
- Uma migration é aplicada no build, antes de a versão nova entrar no ar, então a versão anterior ainda atende com o banco já migrado por alguns instantes. Escreva as migrations de forma que a versão anterior continue funcionando com elas (por exemplo, crie uma coluna nova antes de remover a antiga, em duas versões).
- O `Instant Rollback` da Vercel volta o app, mas não o banco. Para desfazer uma migration, restaure o banco (veja o [backup](./backup.md#restaurando)).

## Próximos passos

- [Instalação](./instalacao.md): o primeiro acesso de uma empresa e o cadastro das próximas.
- [Atualização](./atualizacao.md): como o app e o agente recebem as versões novas.
- [Backup e restauração](./backup.md): as cópias do banco no Neon.
