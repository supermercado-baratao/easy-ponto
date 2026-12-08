# Agente de sincronização

O agente de sincronização é um programa pequeno que roda na loja, na mesma rede do relógio de ponto. A cada 2 horas, e sempre que alguém pede em `Registros de ponto`, ele lê do relógio os funcionários, os dados da empresa e as batidas novas e os envia para o Easy Ponto. Ele não tem tela nem banco de dados: guarda só o endereço do Easy Ponto e o token da empresa, que só serve para enviar os dados do relógio dessa empresa.

## O que você precisa

- Um computador Linux ligado o tempo todo, na mesma rede do relógio de ponto, com o [Docker Engine](https://docs.docker.com/engine/install/) instalado.
- Internet, para o agente falar com o Easy Ponto e receber os pedidos de sincronização pelo [Ably](https://ably.com) (conexões de saída pela porta 443).
- O relógio de ponto cadastrado em `Configurações` (IP, login e senha). O agente busca essas credenciais no Easy Ponto a cada sincronização, então trocar a senha do relógio no app basta.

Os comandos são digitados no terminal desse computador. Se o seu usuário não estiver no grupo `docker`, coloque `sudo` antes de cada comando `docker`.

## 1. Escolha a data de início

Em `Configurações`, no quadro "Sincronização com o relógio", informe em "Sincronizar a partir de" o primeiro dia cujas batidas devem entrar no Easy Ponto e clique em `Salvar data`. As batidas anteriores a essa data ficam de fora. Sem a data, a sincronização não começa.

Depois da primeira sincronização, o Easy Ponto continua do último registro recebido (o NSR), sem pular nenhum: se o relógio devolver uma sequência com um buraco ou um registro diferente do recebido antes, a sincronização inteira é recusada e nada é salvo.

## 2. Gere o token

No mesmo quadro, clique em `Gerar token` e confirme. O token aparece uma única vez: copie-o antes de fechar a janela. Se ele se perder, gere outro: o anterior deixa de funcionar na hora.

> [!WARNING]
> Quem tem o token envia dados de ponto para a sua empresa. Guarde-o só no `.env` do agente e nunca o publique.

## 3. Instale o agente

Crie uma pasta, baixe o `compose.agent.yaml` e o modelo das variáveis de ambiente:

```bash
mkdir easy-ponto-agente
cd easy-ponto-agente
curl -fsSL -o compose.yaml https://raw.githubusercontent.com/supermercado-baratao/easy-ponto/main/compose.agent.yaml
curl -fsSL -o .env https://raw.githubusercontent.com/supermercado-baratao/easy-ponto/main/.env.agent.example
```

Abra o `.env` e preencha:

- `EASY_PONTO_URL`: o endereço do Easy Ponto, o mesmo que você abre no navegador.
- `EASY_PONTO_TOKEN`: o token do passo anterior.

Deixe o arquivo legível só pelo seu usuário e inicie o agente:

```bash
chmod 600 .env
docker compose up -d
```

O agente sincroniza assim que inicia e depois a cada 2 horas, e volta sozinho quando o computador é reiniciado.

## 4. Confira

Em `Configurações`, o histórico do quadro "Sincronização com o relógio" mostra cada sincronização, com a situação, os NSRs lidos e as batidas salvas. Em `Registros de ponto`, a página mostra quando foi a última sincronização e avisa quando ela falhou. Se nenhuma sincronização der certo por 6 horas, a falta aparece em `Pendências`.

O agente também escreve no log o que fez:

```bash
docker compose logs -f
```

## 5. Sincronize na hora

Em `Registros de ponto`, o botão `Sincronizar` pede ao agente uma sincronização sem esperar as 2 horas:

- `Novas batidas`: lê as batidas registradas depois da última sincronização.
- `Período…`: lê de novo as batidas entre a data inicial e a final, por exemplo para recuperar um trecho de uma sincronização recusada. As batidas que já estão no Easy Ponto não se repetem, e as de fora do período ficam para a próxima sincronização. O período não pode começar antes da data de início do passo 1 nem terminar depois de hoje.

O botão mostra "Sincronizando…" até a sincronização terminar e então atualiza a página. Se o agente não estiver conectado, o Easy Ponto avisa na hora, e as batidas chegam na próxima sincronização automática. No histórico de `Configurações`, a sincronização pedida aparece como manual, com o período pedido.

O agente avisa no log quando se conecta para receber os pedidos e quando perde a conexão, e volta a se conectar sozinho. Se o Ably sair do ar, a sincronização de 2 horas continua.

## 6. Importe o AFD quando o agente não alcança o relógio

Se o agente não consegue ler o relógio (rede, relógio com defeito) ou uma sincronização é recusada, traga as batidas pelo AFD do relógio, em `.txt`. Em `Configurações`, no card da sincronização, clique em `Importar AFD`:

1. Confira o modelo e o número de série mostrados: só o AFD do relógio da empresa pode ser importado, porque o Easy Ponto continua as sincronizações pelo número de cada registro (NSR) desse relógio. O número aparece depois da primeira sincronização do agente.
2. Escolha o arquivo e digite o número de série para confirmar.
3. Clique em `Importar`.

As batidas que já estão no Easy Ponto não se repetem, e os funcionários que só aparecem no arquivo entram como desligados. A importação aparece no histórico como "Arquivo AFD". Ela não resolve o aviso de sincronização atrasada: confira o agente mesmo assim.

## Atualização

Para instalar uma versão nova do agente, de dentro da pasta:

```bash
docker compose pull
docker compose up -d
```

Para parar o agente, use `docker compose stop`.
