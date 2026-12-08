# Backup e restauração

Tudo o que o app guarda fica no banco Postgres, no Neon: as empresas, os funcionários, as batidas, as escalas, as justificativas e o banco de horas. Quem cuida das cópias é quem mantém o Easy Ponto (veja o [deploy](./deploy.md)).

> [!WARNING]
> O banco tem os dados pessoais dos funcionários de todas as empresas (LGPD). Guarde as cópias num lugar com acesso restrito e nunca as compartilhe. Os dados de um ex-funcionário descartado no app continuam nas cópias feitas antes do descarte e no histórico do Neon até ele expirar (veja [Guarda e descarte dos registros de ponto](./guarda-dos-registros.md)).

## O histórico do Neon

O Neon guarda o histórico do banco por um período que depende do plano (a janela de histórico, ou _history window_), e qualquer momento dentro dela pode ser restaurado. Esse histórico já cobre um erro numa atualização ou um dado apagado por engano, mas fica no próprio Neon: guarde também cópias fora dele.

## Fazendo o backup

O backup é uma cópia do banco num único arquivo, feita com o `pg_dump` pela conexão direta. Copie a `DATABASE_URL_UNPOOLED` do projeto na Vercel (`Settings > Environment Variables`, no ambiente Production) e rode, num computador com o [Docker](https://docs.docker.com/engine/install/), trocando `<conexão direta>` por ela:

```bash
docker run --rm postgres:18-alpine pg_dump '<conexão direta>' --format=custom > "easy-ponto-backup-$(date +%F).dump"
```

O arquivo `easy-ponto-backup-<data>.dump`, por exemplo `easy-ponto-backup-2026-11-18.dump`, aparece na pasta em que o comando rodou. O app continua funcionando durante o backup. Faça um com frequência (toda semana, de preferência) e guarde-o fora do Neon, num HD externo ou noutro serviço de nuvem.

## Restaurando

A restauração **apaga os dados atuais do banco** e coloca no lugar os de antes. Tudo o que foi salvo depois daquele momento se perde, em todas as empresas.

### Pelo histórico do Neon

No Neon, selecione o branch de produção e abra `Backup & Restore`. Em `Restore from history`, escolha o momento a restaurar e confirme. O Neon guarda o estado de antes da restauração num branch à parte (`<branch>_old_<data>`, na página `Branches`), então ela também pode ser desfeita. O app volta a usar o banco restaurado na hora.

### Por um arquivo de backup

Para um momento fora da janela do Neon, restaure o arquivo pela conexão direta:

```bash
docker run --rm -i postgres:18-alpine pg_restore --dbname='<conexão direta>' --clean --if-exists --no-owner < easy-ponto-backup-2026-11-18.dump
```

Depois, abra o app no navegador e confira se os funcionários e as batidas voltaram. As contas vêm do backup: se o backup for restaurado num projeto novo, mantenha o mesmo `BETTER_AUTH_SECRET` de produção, para as sessões continuarem válidas. Se o backup veio de uma versão mais antiga do app, o próximo deploy aplica as migrations que faltam.
