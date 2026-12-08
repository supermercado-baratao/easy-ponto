# Atualização

O Easy Ponto tem duas partes, que se atualizam de jeitos diferentes: o app, na Vercel, e o agente de sincronização, na loja.

As novidades de cada versão ficam na página de [releases](https://github.com/supermercado-baratao/easy-ponto/releases) do projeto.

## O app

O app se atualiza sozinho: cada mudança na `main` é publicada pela Vercel (veja o [deploy](./deploy.md)), e quem usa o app só precisa recarregar a página. Os funcionários, as batidas e o resto do banco ficam no Neon e continuam lá.

Antes de publicar, o build aplica as migrations pendentes, que ajustam o banco para o formato da versão nova. O Neon guarda o histórico do banco, então dá para voltar a um momento anterior à atualização (veja [Restaurando](./backup.md#restaurando)).

### Voltando para a versão anterior

Se a versão nova der problema, em `Deployments`, na Vercel, abra o deploy anterior e use `Instant Rollback`. Isso volta só o app: se a versão nova mudou o banco de um jeito que a anterior não entende, [restaure o banco](./backup.md#restaurando) para um momento anterior ao deploy. Os dados salvos depois desse momento se perdem.

Se o problema não for urgente, abra uma [issue](https://github.com/supermercado-baratao/easy-ponto/issues) contando o que aconteceu, sem nomes, PIS ou CPF de funcionários.

## O agente de sincronização

As versões novas do agente são publicadas como imagens Docker. Na pasta do agente (a mesma da [instalação do agente](./agente-de-sincronizacao.md#3-instale-o-agente)):

```bash
docker compose pull
docker compose up -d
```

O `pull` baixa a imagem nova e o `up -d` recria o agente com ela. Para apagar as imagens antigas, que não são mais usadas, rode `docker image prune`.

### Escolhendo a versão

O `compose.yaml` do agente usa a imagem `ghcr.io/supermercado-baratao/easy-ponto-agent:latest`, que é sempre a versão mais recente. Para controlar quando o agente muda de versão, troque o `latest` na linha `image` por uma destas opções:

| Tag               | Recebe                                                         |
| ----------------- | -------------------------------------------------------------- |
| `latest`          | Todas as versões novas                                         |
| `1.0` (exemplo)   | Só as correções da versão 1.0 (`1.0.1`, `1.0.2`...)            |
| `1.0.0` (exemplo) | Nada: o agente fica nessa versão até você trocar a tag de novo |

Depois de mudar a tag, rode `docker compose pull` e `docker compose up -d`. O agente guarda só o endereço do app e o token, então voltar para uma versão anterior é só trocar a tag de novo.
