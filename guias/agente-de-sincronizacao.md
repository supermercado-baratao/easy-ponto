# Agente de sincronização

O agente de sincronização é um programa pequeno que roda na loja, na mesma rede do relógio de ponto. A cada 2 horas, e sempre que alguém pede em `Registros de ponto`, ele lê do relógio os funcionários, os dados da empresa e as batidas novas e os envia para o Easy Ponto. Ele também leva ao relógio o que é pedido no Easy Ponto: o cadastro, a alteração e a remoção de funcionários e o acerto da data e da hora. Ele não tem tela nem banco de dados: guarda só o endereço do Easy Ponto e o token da empresa, que só serve para trocar dados do relógio dessa empresa.

## O que você precisa

- Um computador Linux ligado o tempo todo, na mesma rede do relógio de ponto, com o [Docker Engine](https://docs.docker.com/engine/install/) instalado.
- Internet, para o agente falar com o Easy Ponto e receber os pedidos de sincronização pelo [Ably](https://ably.com) (conexões de saída pela porta 443).
- O relógio de ponto cadastrado em `Configurações › Relógio de ponto` (IP, login e senha). O agente busca essas credenciais no Easy Ponto a cada sincronização, então trocar a senha do relógio no app basta.

Os comandos são digitados no terminal desse computador. Se o seu usuário não estiver no grupo `docker`, coloque `sudo` antes de cada comando `docker`.

## 1. Escolha a data de início

Em `Configurações › Relógio de ponto`, na seção "Agente de sincronização", informe em "Sincronizar a partir de" o primeiro dia cujas batidas devem entrar no Easy Ponto e clique em `Salvar data`. As batidas anteriores a essa data ficam de fora. Sem a data, a sincronização não começa.

Depois da primeira sincronização, o Easy Ponto continua do último registro recebido (o NSR), sem pular nenhum: se o relógio devolver uma sequência com um buraco ou um registro diferente do recebido antes, a sincronização inteira é recusada e nada é salvo.

## 2. Gere o token

Na mesma seção, clique em `Gerar token` e confirme. O token aparece uma única vez: copie-o antes de fechar a janela. Se ele se perder, gere outro: o anterior deixa de funcionar na hora.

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

Abra o `.env` no editor do terminal:

```bash
nano .env
```

Preencha as duas linhas depois do `=`, sem espaços e sem aspas:

- `EASY_PONTO_URL`: o endereço do Easy Ponto, o mesmo que você abre no navegador. Se o mesmo Easy Ponto também abre por outro endereço (por exemplo, um computador da loja), coloque os dois separados por vírgula, sem espaço: o agente usa o primeiro e passa para o seguinte só quando o anterior não responde.
- `EASY_PONTO_TOKEN`: o token do passo anterior. Para colar no terminal, use Ctrl + Shift + V ou o botão direito do mouse.

O arquivo fica assim (com o seu endereço e o seu token):

```dotenv
EASY_PONTO_URL=https://ponto.suaempresa.com.br
EASY_PONTO_TOKEN=o-token-gerado-no-easy-ponto
```

Para salvar, aperte Ctrl + O e depois Enter. Para sair do editor, aperte Ctrl + X. As linhas que começam com `#` são só explicações e podem ficar como estão.

Se o `curl` do `.env` falhou, o `nano .env` cria o arquivo vazio: digite as duas linhas acima e salve do mesmo jeito.

Deixe o arquivo legível só pelo seu usuário e inicie o agente:

```bash
chmod 600 .env
docker compose up -d
```

O agente sincroniza assim que inicia e depois a cada 2 horas, e volta sozinho quando o computador é reiniciado.

## 4. Confira

Em `Configurações › Relógio de ponto`, o quadro do topo mostra a situação do agente, a última sincronização com sucesso, a próxima prevista e o relógio atual. As "Últimas sincronizações" mostram cada sincronização, com a situação, os NSRs lidos e as batidas salvas, e `Ver todo o histórico` abre as 20 mais recentes. Em `Registros de ponto`, a página mostra quando foi a última sincronização e avisa quando ela falhou. Se nenhuma sincronização der certo por 6 horas, a falta aparece em `Pendências`.

O agente também escreve no log o que fez:

```bash
docker compose logs -f
```

Assim que inicia, o agente testa cada endereço de `EASY_PONTO_URL` e escreve no log o nome da empresa que encontrou nele ou o motivo da falha: sem resposta (endereço errado ou fora do ar), uma resposta que não é do Easy Ponto ou o token inválido. Quando passa a usar outro endereço, ele também avisa no log.

## 5. Sincronize na hora

Em `Registros de ponto`, o botão `Sincronizar` pede ao agente uma sincronização sem esperar as 2 horas:

- `Novas batidas`: lê as batidas registradas depois da última sincronização.
- `Período…`: lê de novo as batidas entre a data inicial e a final, por exemplo para recuperar um trecho de uma sincronização recusada. As batidas que já estão no Easy Ponto não se repetem, e as de fora do período ficam para a próxima sincronização. O período não pode começar antes da data de início do passo 1 nem terminar depois de hoje.

O botão mostra "Sincronizando…" até a sincronização terminar e então atualiza a página. Se o agente não estiver conectado, o Easy Ponto avisa na hora, e as batidas chegam na próxima sincronização automática. No histórico de `Configurações › Relógio de ponto`, a sincronização pedida aparece como manual, com o período pedido.

O agente avisa no log quando se conecta para receber os pedidos e quando perde a conexão, e volta a se conectar sozinho. Se o Ably sair do ar, a sincronização de 2 horas continua.

## 6. Cadastre os funcionários e acerte a hora do relógio

O Easy Ponto envia ao relógio os funcionários e a hora, sem precisar mexer no próprio relógio:

- Admissão: em `Funcionários`, clique em `Cadastrar funcionário`, preencha o nome, o CPF, o PIS e a matrícula e clique em `Cadastrar`. Depois, no botão `Relógio de ponto` do funcionário, clique em `Enviar para o relógio`. A biometria (digital ou face) continua sendo cadastrada no próprio relógio.
- Alteração: corrija o nome, o PIS, o CPF ou a matrícula no cadastro do funcionário e envie-o para o relógio de novo. Até o envio, cada sincronização traz de volta os dados do relógio. Os relógios da Portaria 671 identificam o funcionário pelo CPF, e os anteriores pelo PIS: o Easy Ponto descobre qual é o seu e só envia o funcionário que tem o documento que o relógio usa. O PIS só muda antes da primeira batida e com o funcionário fora do relógio, e o CPF não muda enquanto o funcionário está em um relógio que o usa.
- Desligamento: no botão `Relógio de ponto` do funcionário, clique em `Remover do relógio`. A remoção apaga também a biometria dele no relógio, e as batidas continuam no Easy Ponto. Ao salvar um desligamento, o Easy Ponto lembra de remover o funcionário do relógio, e `Pendências` lista os desligados que continuam nele.
- Data e hora: em `Configurações › Relógio de ponto`, na seção "Agente de sincronização", clique em `Acertar data e hora do relógio`. O agente acerta o relógio com a hora de Brasília no momento em que executa o pedido.

Os pedidos ficam numa fila da empresa. O Easy Ponto avisa o agente pelo Ably, sem nenhum dado pessoal, e o agente busca os pedidos com o token da empresa, executa um por um e devolve o resultado. Ele também lê a fila sempre que liga e a cada 2 horas, então um pedido feito com o agente desligado é executado quando ele voltar. Os pedidos e a sincronização nunca usam o relógio ao mesmo tempo. A situação de cada pedido (aguardando o agente, em andamento, concluído ou com o erro) aparece no botão `Relógio de ponto` do funcionário e em `Configurações › Relógio de ponto`. Um pedido sem resposta do agente por 10 minutos aparece como falho: confira no relógio se ele foi feito e, se não foi, peça de novo.

## 7. Importe o AFD quando o agente não alcança o relógio

Se o agente não consegue ler o relógio (rede, relógio com defeito) ou uma sincronização é recusada, traga as batidas pelo AFD do relógio, em `.txt`. Em `Configurações › Relógio de ponto`, ao lado das "Últimas sincronizações", clique em `Importar AFD`:

1. Confira os relógios mostrados: só o AFD de um relógio da empresa, o atual ou um anterior, pode ser importado, porque o número de cada registro (NSR) recomeça em cada relógio e as batidas do arquivo ficam com o relógio escolhido. O número de fabricação de um relógio aparece depois da primeira sincronização do agente com ele.
2. Escolha o arquivo e digite o número de fabricação do relógio de onde ele veio para confirmar.
3. Clique em `Importar`.

Se o relógio é da Portaria 671, exporte o AFD nesse formato: no formato antigo ele é recusado.

As batidas que já estão no Easy Ponto não se repetem, e os funcionários que só aparecem no arquivo entram como desligados. A importação aparece no histórico como "Arquivo AFD". Ela não resolve o aviso de sincronização atrasada: confira o agente mesmo assim.

## 8. Troque o relógio

O número de cada registro (NSR) recomeça no relógio novo, então o Easy Ponto guarda as batidas e o último NSR de cada relógio da empresa. Para trocar o relógio:

1. Se o relógio novo é da Portaria 671, preencha antes o CPF de todos os funcionários ativos: ele não conhece o PIS. Enquanto alguém que está no relógio estiver no Easy Ponto sem o CPF, a sincronização é recusada e diz de quem ele falta, para as batidas não irem para um cadastro repetido.
2. Se possível, sincronize o relógio antigo uma última vez, ou exporte o AFD dele para importar depois.
3. Em `Configurações › Relógio de ponto`, na seção "Conexão", salve o IP, o login e a senha do relógio novo.
4. Na próxima sincronização, o agente encontra um número de fabricação diferente e a sincronização é recusada, sem salvar nada. `Configurações › Relógio de ponto` e `Pendências` avisam do relógio encontrado.
5. Confira o número de fabricação do relógio novo e clique em `Confirmar a troca`. O aviso também lista os funcionários ativos sem CPF, que um relógio da Portaria 671 não reconhece. Se o relógio não foi trocado, confira o IP e clique em `Recusar`.

Depois da troca, a sincronização seguinte lê as batidas do relógio novo a partir da data de início, e as do relógio anterior continuam salvas. O AFD do relógio anterior ainda pode ser importado pelo passo 7, digitando o número de fabricação dele. Se a empresa voltar a usar um relógio anterior, a troca é confirmada do mesmo jeito, e a sincronização continua do último NSR recebido dele.

## Atualização

Para instalar uma versão nova do agente, de dentro da pasta:

```bash
docker compose pull
docker compose up -d
```

Para parar o agente, use `docker compose stop`.
