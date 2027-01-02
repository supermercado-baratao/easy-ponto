# Tutorial

Este tutorial percorre o Easy Ponto do zero, na ordem em que uma empresa começa a usá-lo: da criação da conta ao espelho de ponto assinado. Ele roda no seu computador, num ambiente de treino com uma empresa fictícia, então nada do que você faz aqui chega aos dados reais.

Cada etapa diz o que fazer e o que deve aparecer no fim. As etapas dependem das anteriores, então siga a ordem.

## Prepare o ambiente de treino

Você precisa do projeto instalado (veja o [`README.md`](../README.md)) e do Docker aberto.

1. Crie o banco de treino vazio. O comando apaga só o banco `easy_ponto_review`:

   ```bash
   pnpm review:reset --empty
   ```

2. Gere o relatório do sistema de ponto anterior, em `.ux-review/pontofinal-exemplo.xls`:

   ```bash
   pnpm review:report
   ```

3. Em um terminal, ligue o relógio de ponto simulado. Ele tem 37 funcionários e as batidas de 01/10/2026 a 27/12/2026:

   ```bash
   pnpm review:clock
   ```

4. Em outro terminal, abra o app. O comando compila o app antes, o que leva cerca de 2 minutos, e termina com `Ready`:

   ```bash
   pnpm review:start
   ```

5. Abra `http://localhost:3003/entrar`.

Os dois terminais ficam abertos durante o tutorial, e `Ctrl C` encerra cada um. Os dados continuam no banco, então dá para parar entre duas etapas e voltar outro dia: com o Docker aberto, ligue o banco com `pnpm services:up` e repita os passos 3 e 4. O relógio guarda as alterações só enquanto está ligado: ao reiniciar, um funcionário enviado na etapa 11 some dele.

> [!NOTE]
> As datas da empresa fictícia são fixas. As telas abrem no mês atual, então, a partir de janeiro de 2027, filtre pelas datas que cada etapa indica. As pendências só olham os últimos 30 dias, e diminuem com o tempo.

### Dados usados no tutorial

| Para                             | Use                                                        |
| -------------------------------- | ---------------------------------------------------------- |
| Código de configuração           | `development-setup-token`                                  |
| Conta de quem administra         | `ana@exemplo.test`, senha `senha-de-teste`                 |
| Relógio de ponto                 | IP `127.0.0.1`, login `admin`, senha `admin`               |
| Funcionário que entra no sistema | Cauã Souza, CPF `55872699654`, primeira senha `55872souza` |

### Gravar as etapas para a revisão

Quem está revisando a interface abre o app pelo gravador, em um terceiro terminal, no lugar do passo 5:

```bash
pnpm review:record 01-criar-conta
```

O nome é o de cada etapa. Aperte `F8` para anotar o que incomodou e feche o navegador ao terminar. A gravação guarda os cliques, os tempos de resposta, as telas e as suas anotações, só no seu computador, em `.ux-review/recordings/`. Não use dados reais: o que você digita pode aparecer nas capturas de tela.

## Primeiro acesso

### 01-criar-conta

Enquanto não existe nenhuma conta, a página de entrada leva à configuração inicial.

1. Preencha o `Código de configuração`, o nome da empresa (`Supermercado Exemplo`), o seu nome (`Ana Gestora`), o e-mail e a senha.
2. Clique em `Cadastrar`.

**No fim:** você está em `Configurações`, com o título `Faltam 3 passos para começar`.

### 02-conectar-relogio

1. No passo `Cadastrar o relógio de ponto`, clique em `Cadastrar`.
2. Clique em `Adicionar relógio` e preencha o nome (`Entrada`), o endereço, o login e a senha.
3. Em `Sincronizar a partir de`, informe `01/10/2026`.
4. Clique em `Adicionar`.

**No fim:** o relógio `Entrada` aparece na lista. A situação `Sem token` é esperada: numa loja, um [agente de sincronização](./agente-de-sincronizacao.md) lê o relógio, e aqui o próprio app faz isso.

### 03-sincronizar

1. Abra `Registros de Ponto`.
2. Clique em `Sincronizar` e em `Novas batidas`.

**No fim:** a mensagem `Sincronização concluída! 7827 batidas novas.`, e os funcionários aparecem na página. Um aviso diz que os dias estão sem escala, até a etapa 08. Se a página abriu em outros dias, clique em `Ver batidas` na mensagem.

### 04-dados-da-empresa

1. Abra `Configurações › Empresa` e clique em `Trazer do relógio`.
2. Confira os campos diferentes e clique em `Aplicar`.

**No fim:** o endereço, o CPF do responsável, o CNPJ e o CEI estão preenchidos. O certificado digital só é preciso para o AEJ, e fica de fora do tutorial.

### 05-adicionais

1. Abra `Configurações › Adicionais de hora extra` e clique em `Definir adicionais`.
2. Informe 60% para o dia útil, 100% para a folga e 100% para o feriado.
3. Clique em `Salvar adicionais`.

**No fim:** a `Visão geral` de `Configurações` não mostra mais nenhum passo pendente. Saiba mais no guia dos [adicionais de hora extra](./adicionais-de-hora-extra.md).

### 06-regras-da-jornada

1. Abra `Configurações › Regras da jornada`.
2. Confira as tolerâncias (5 minutos por batida e 10 por dia) e os limites da jornada.
3. Em `Avisos`, veja o que cada aviso controla.
4. Clique em `Salvar regras`, sem mudar os valores.

**No fim:** você sabe dizer o que cada regra muda no cálculo do dia. Saiba mais no guia das [regras da jornada](./regras-da-jornada.md).

### 07-regime

Por padrão, a hora extra é paga. Nesta etapa, ela passa a ir para o banco de horas.

1. Abra `Configurações › Regime de jornada` e edite a versão de `05/10/1988`.
2. Abra a seção `Hora extra` e, em `Destino da hora extra`, escolha `Banco de horas`.
3. Na seção `Banco de horas`, em `Base do banco de horas`, escolha `Acordo ou convenção coletiva`, e em `Prazo do banco de horas`, `Um número de meses`, com 12 meses.
4. Clique em `Salvar versão`.
5. Edite a versão de `16/12/2026`, escolha a de `05/10/1988` em `Copiar de outra versão`, e salve. Os limites e os descansos dela não mudam.

**No fim:** as duas versões mostram o banco de horas na lista. Saiba mais no guia do [regime de jornada](./regime-de-jornada.md).

### 08-importar-relatorio

O relatório traz o que o relógio não tem: as escalas, os cargos, as batidas incluídas à mão e as justificativas.

1. Abra `Configurações › Importação`, clique em `Escolher relatório` e selecione `.ux-review/pontofinal-exemplo.xls`. O período é de 01/10/2026 a 27/12/2026, com 37 funcionários encontrados. Clique em `Continuar`.
2. Em `Cadastros`, escolha o tipo de cada código:

   | Código            | Tipo de justificativa        |
   | ----------------- | ---------------------------- |
   | `Folga` e `FOLGA` | Compensação                  |
   | `ABONO`           | Abono                        |
   | `ATESMED`         | Atestado médico              |
   | `ATESCOM`         | Declaração de comparecimento |
   | `FERIAS`          | Férias                       |
   | `FALTAJU`         | Falta justificada            |

3. Em `Escalas`, confira os grupos mostrados, mantenha `Usar o horário do relatório` em todos e continue.
4. Em `Conferência`, veja os avisos e clique em `Revisar`, sem escolher nada.
5. Em `Revisão`, confira os totais: 25 escalas, 385 batidas incluídas, 15 desconsideradas e 272 justificativas. Clique em `Importar`.

**No fim:** a tela `Relatório importado`, com os totais e os links para continuar. Ficaram de propósito cinco dias com uma batida a menos e três faltas sem justificativa, para as próximas etapas.

## Cadastros

### 09-feriados

1. Abra `Feriados` e confira os feriados nacionais de 2026.
2. Clique em `Cadastrar feriado` e cadastre `Aniversário da cidade`, municipal, em 08/12/2026.

**No fim:** o feriado aparece na lista, entre os de novembro e o Natal.

### 10-motivos-e-tipos

1. Abra `Motivos de Batida` e cadastre um motivo.
2. Edite o motivo que você cadastrou.
3. Abra `Tipos de Justificativa` e compare `Abono`, `Falta justificada` e `Atestado médico`.

**No fim:** você sabe qual tipo usar quando um funcionário falta por doença, e qual usar quando a empresa o libera.

### 11-cadastrar-funcionario

1. Abra `Funcionários` e clique em `Cadastrar funcionário`.
2. Preencha o nome (`Teste Tutorial`), o CPF (`529.982.247-25`), a matrícula (`99001`) e a admissão (`28/12/2026`), e clique em `Cadastrar`.
3. Na linha do funcionário, clique em `Relógio de ponto` e em `Enviar para o relógio`.

**No fim:** a mensagem `Funcionário enviado para o relógio!`.

### 12-criar-escala

1. Abra `Escalas` e clique em `Cadastrar escala`.
2. Informe o nome (`Tutorial 5x2`), escolha o modelo `5x2 (44 horas semanais)` e o início em `28/12/2026`. Ajuste os horários se quiser, e clique em `Salvar`.
3. Na escala criada, clique em `Vincular funcionários`, informe o início em `28/12/2026`, marque `Teste Tutorial` e clique em `Salvar`.

**No fim:** a escala mostra que 1 funcionário a segue hoje.

### 13-dar-acesso

1. Abra `Membros` e clique em `Adicionar membro`.
2. Cadastre `Vera Visualizadora`, com o e-mail `vera@exemplo.test`, o papel `Visualizador` e uma senha temporária.
3. No menu da conta, no rodapé do menu lateral, clique em `Sair` e entre com a conta de Vera. No primeiro acesso, o app pede uma senha nova.
4. Procure o que Vera não pode fazer, saia e entre de novo com a sua conta.

**No fim:** Vera vê os dados, mas não encontra os botões de cadastrar e editar.

## Dia a dia

### 14-conferir-ponto-do-dia

1. Abra `Ponto Diário` e filtre pelo dia `24/12/2026`.
2. Descubra quem está com batidas ímpares, quem se atrasou e quem está justificado.

**No fim:** você encontrou Cauã Souza e Fabrício Oliveira com batidas ímpares. No dia atual, quase todos aparecem como ausentes, já que as batidas terminam em 27/12.

### 15-corrigir-batidas

Quatro funcionários esqueceram uma batida. Em `Registros de Ponto`, escolha cada um e filtre dezembro de 2026. Clique nas batidas do dia, ou em `Tratar batidas` no menu de ações, e inclua o horário com o motivo `Esquecimento`:

| Funcionário       | Dia        | Horário que falta |
| ----------------- | ---------- | ----------------- |
| Antônio Macedo    | 26/12/2026 | 17:24             |
| Rafael Nogueira   | 26/12/2026 | 14:00             |
| Fabrício Costa    | 26/12/2026 | 13:00             |
| Fabrício Oliveira | 24/12/2026 | 17:24             |

**No fim:** a mensagem diz o horário incluído, e as batidas incluídas aparecem com um asterisco. A de Cauã Souza fica para a etapa 17.

### 16-justificar-faltas

1. Em `Registros de Ponto`, escolha `Salvador Martins`, filtre dezembro de 2026 e, nas ações de 18/12/2026, clique em `Justificar`. Use o tipo `Atestado médico`.
2. Faça o mesmo com `Sr. Leonardo Albuquerque`, com uma só justificativa de 22/12/2026 a 23/12/2026, do tipo `Falta justificada`.

**No fim:** os três dias deixam de aparecer como falta.

### 17-acesso-do-funcionario

Agora você é o Cauã, que esqueceu de bater a saída e quer trocar uma folga.

1. Saia da sua conta. Na página de entrada, escolha `CPF` e entre com o CPF e a primeira senha dele. O app pede uma senha nova.
2. Em `Meu Ponto`, abra as solicitações de 24/12/2026 e clique em `Solicitar inclusão de batida`. Peça a batida das 17:24, com o motivo `Esquecimento`.
3. Clique em `Solicitar troca de folga`, escolha a folga que quer trocar, como um domingo de janeiro, e o dia em que quer folgar, escreva a justificativa e envie.

**No fim:** as duas solicitações aparecem como pendentes.

### 18-responder-solicitacoes

1. Entre de novo com a sua conta e abra `Solicitações`.
2. Aprove a batida de 24/12/2026.
3. Leia o que a troca de folga causa e decida: aprove, ou recuse com um motivo. Um pedido com alertas pede uma confirmação.

**No fim:** não há solicitações pendentes, e cada uma está em `Aprovadas` ou `Recusadas`.

### 19-ajustar-calendario

1. Abra `Calendário`, vá para janeiro de 2027 e escolha `Caio Souza`.
2. Clique em 12/01/2027, escolha `Folga` e salve.
3. Clique no domingo 17/01/2027, escolha `Trabalho` e salve.

**No fim:** o resumo do mês mostra 2 ajustes.

### 20-resolver-pendencias

1. Abra `Pendências`. São mais de 600, quase todas alertas sobre as batidas e os descansos.
2. Escolha um item de `Alertas das batidas`, entenda o que aconteceu e dispense-o.
3. Encontre o item dispensado em `Dispensadas` e traga-o de volta.
4. Tente responder: qual destas pendências você resolveria primeiro?

**No fim:** não há um número certo de pendências restantes. O que importa para a revisão é a dificuldade de escolher.

### 21-ferias-e-sobreaviso

1. Abra `Férias` e veja quem está perto do prazo. Tente planejar as férias de um deles.
2. Abra `Sobreaviso e Prontidão` e cadastre um período para um funcionário.

**No fim:** as férias planejadas e o período aparecem nas páginas.

### 22-organizar-equipe

1. Abra `Grupos` e cadastre um setor. Depois, inclua um funcionário nele, em `Funcionários`.
2. Abra `Funções` e use `Cadastrar os cargos da folha`.
3. Abra `Regras de Folga` e leia o formulário de cadastro. Não precisa salvar.
4. Abra `Expedientes` e confira quem trabalha no próximo sábado.

**No fim:** o funcionário mostra o grupo na lista de `Funcionários`.

## Fechamento do mês

### 23-banco-de-horas

1. Abra `Relatório de Horas`, clique em `Iniciar o banco de horas` e informe `01/10/2026`.
2. Filtre de 01/10/2026 a 31/10/2026 e confira os saldos.
3. Baixe o `Extrato do banco` de um funcionário.
4. Clique em `Fechar período` e confirme em `Fechar`.

**No fim:** a página avisa que o período está fechado e oferece `Reabrir período`.

### 24-espelho-e-assinatura

1. Abra `Espelho de Ponto`, informe de 01/10/2026 a 31/10/2026 e clique em `Baixar espelho`.
2. Abra `Assinaturas do Espelho` em novembro de 2026, desmarque todos, marque `Cauã Souza` e clique em `Enviar`.
3. Entre como Cauã, baixe o espelho em `Meu Ponto` e clique em `Concordo`.
4. Volte para a sua conta e confira a resposta em `Assinaturas do Espelho`.

**No fim:** Cauã aparece como `Concordou`, com a data e a hora. Saiba mais no guia do [Espelho de Ponto e do AEJ](./espelho-de-ponto-e-aej.md).

### 25-relatorios

Use novembro de 2026 e tente responder a cada pergunta:

1. `Totais do Período`: quem fez mais horas extras?
2. `Absenteísmo`: qual é a taxa da empresa?
3. `Relatório da Contabilidade`: o que falta para exportar a folha?
4. `Relatório da Escala`: quem está abaixo dos descansos da semana?
5. `Intervalos`, no dia 24/12/2026: em que horário há mais gente em intervalo?

**No fim:** você sabe quais perguntas cada relatório responde bem, e quais não.

### 26-visao-geral

1. Abra o `Dashboard` e pense no que você esperava encontrar ali.
2. Abra `Atividades` e encontre a batida que você incluiu para Antônio Macedo, ou o registro da justificativa de Salvador Martins.
3. Use `Buscar` (`Ctrl K`) para chegar a três páginas sem usar o menu.
4. Repita uma etapa que incomodou numa janela estreita, como a de um celular.

**No fim:** o tutorial acabou. `pnpm review:reset --empty` apaga tudo e recomeça.
