# Regime de jornada

O regime de jornada é o conjunto de regras da empresa que a lei, a convenção ou o acordo coletivo definem: os limites da jornada e os descansos, o destino das horas extras, o banco de horas, as faltas, os feriados trabalhados e o saldo na rescisão. É a configuração com mais efeito no cálculo, e fica em **Configurações > Regime de jornada**.

O regime não é um horário de trabalho. Os horários ficam em **Escalas**, e cada funcionário segue a sua. O regime é o teto que vale para todas elas: a central de pendências avisa das escalas que passam dos limites dele.

> [!IMPORTANT]
> Confira o regime com a contabilidade antes de salvar. Ele decide o que é pago, o que vai para o banco de horas e o que é descontado do salário de cada funcionário.

## As versões por data

O regime tem versões, cada uma a partir de uma data (**Vigente a partir de**). Um dia segue a versão mais recente que começou até ele, e a versão mais antiga vale também para os dias antes dela. Assim, quando a convenção muda, crie uma versão nova a partir da data da mudança: os dias anteriores continuam calculados pela versão antiga.

Uma empresa nova começa com as versões da lei, sem convenção:

| A partir de | Limite semanal | Descansos por semana | Base legal                     |
| ----------- | -------------- | -------------------- | ------------------------------ |
| 05/10/1988  | 44 horas       | 1                    | Constituição Federal, art. 7º  |
| 16/12/2026  | 42 horas       | 2                    | Emenda Constitucional 141/2026 |
| 16/12/2027  | 40 horas       | 2                    | Emenda Constitucional 141/2026 |

Sem convenção, a CLT não tem banco de horas, então essas versões pagam as horas extras, descontam as faltas do salário e pagam o feriado trabalhado em dobro.

## Os limites e os descansos

- **Limite diário** e **Limite semanal:** a jornada máxima da escala, sem contar as horas extras já planejadas nela. Use a carga de um dia normal: numa 5x2 de 42 horas semanais, por exemplo, o limite diário é 08:24. Se só uma escala passa do limite em alguns dias e compensa com dias menores na mesma semana, preencha **Limite diário desta escala** no cadastro dela, em **Escalas**, sem mudar o limite dos outros. O limite semanal é medido em cada semana (segunda a domingo) ou pela média semanal do mês, quando a convenção permite compensar as horas dentro do mês. As escalas compensadas no mês, como a 12x36, sempre usam a média do mês.
- **Descansos por semana:** contados de três formas:
  - **Cada semana:** os descansos de cada semana, de segunda a domingo.
  - **Média do mês:** o regime compensatório de um acordo ou convenção coletiva. Para 2 descansos por semana, são 9 nos meses de 29, 30 ou 31 dias e 8 em fevereiro de 28 dias, com no máximo 6 dias de trabalho seguidos.
  - **Cada semana, com a folga movida compensada no mesmo mês:** a escala tem os descansos de cada semana, e cada folga da escala que vira trabalho tem outra folga num dia de trabalho do mesmo mês, com no máximo 6 dias de trabalho seguidos. Serve para quem move a folga fixa para outra semana do mês, como nas regras de folga. A Portaria mede a média do mês pelo total de folgas, então confirme esta opção com a contabilidade.
- **Domingo de descanso, no máximo a cada quantas semanas:** para todos, 4 pela regra geral e 3 no comércio (Lei 10.101/2000). Para as mulheres, 2, já que o descanso delas no domingo é quinzenal (CLT, art. 386).

## As horas extras e o banco de horas

**Destino da hora extra** diz o que acontece com as horas extras de cada dia:

- **Banco de horas:** todas vão para o banco.
- **Pagamento pelos adicionais:** todas são pagas, e não há banco.
- **Pagamento dos adicionais escolhidos, o resto no banco:** cada percentual dos [adicionais de hora extra](./adicionais-de-hora-extra.md) é marcado como pago ou como banco de horas. Por exemplo, as horas de 100% pagas e as de 50% no banco.

Com o banco de horas, cada percentual tem uma **proporção da compensação**: quanto vale no banco cada hora extra. Com 1, uma hora extra vira uma hora de folga. Com 1,5, uma hora e meia.

O banco de horas só existe com um acordo, e cada um limita o prazo da compensação (CLT, art. 59):

| Base do banco de horas                                    | Prazo máximo |
| --------------------------------------------------------- | ------------ |
| Acordo ou convenção coletiva (§ 2º)                       | 1 ano        |
| Acordo individual escrito (§ 5º)                          | 6 meses      |
| Acordo individual, tácito ou escrito, no mesmo mês (§ 6º) | O mesmo mês  |

O **prazo do banco de horas** é o mesmo mês, um número de meses ou um número de dias, contados do dia trabalhado, até o máximo da base: 365 dias no acordo coletivo e 180 no individual escrito. Use os dias quando a convenção conta o prazo assim, como "a folga em até 40 dias depois do trabalho": com 40 dias, a hora feita em 10/01 pode ser compensada até 19/02.

A hora que vence sem ser compensada sai do banco e é paga pelo seu adicional. A convenção pode ainda limitar o saldo:

- **Teto do saldo:** o que passar dele sai do banco e é pago como hora extra.
- **Piso do saldo negativo:** o que passar dele sai do banco e é descontado do salário.

O regime vale para todos os dias, mas cada caso ainda pode ter outro destino: em **Relatório de horas**, **Pagar horas do saldo** paga parte do saldo positivo de um funcionário, tirada das horas extras mais antigas do banco, e no menu do dia de uma falta que iria para o banco, **Descontar do salário** a desconta do salário, com a perda do descanso semanal da semana.

**Hora extra do tempo parcial:** a hora extra do contrato de tempo parcial é paga ou, se o regime escolher, compensada até o fim da semana seguinte, quando a que sobrar é paga (CLT, art. 58-A, §§ 3º e 5º).

## As faltas

**Falta injustificada** diz o que acontece com o dia de trabalho sem batida:

- **Descontar do banco de horas:** a falta sai do saldo.
- **Descontar do salário:** a falta fica fora do banco, e o relatório de horas a mostra à parte. Ela tira o descanso semanal remunerado da semana (Lei 605/1949, art. 6º) e conta para o 13º e as férias.
- **Usar uma folga do mês ainda não concedida:** a falta vira a folga do mês, quando o acordo coletivo permite adiar as folgas. Enquanto ninguém usa a folga, vale o que estiver em **Quando não houver folga a usar**.

**Perda do descanso semanal remunerado:** quem não cumpre o horário da semana perde a remuneração do descanso e dos feriados dela (Lei 605/1949, art. 6º). Escolha se a perda vem só da falta descontada do salário ou também do atraso e da saída antecipada fora da tolerância. O Easy Ponto aponta as semanas, e a folha calcula o desconto.

## A escala no feriado

**Escala no feriado** diz quem trabalha num feriado cadastrado em **Feriados**:

- **Folga:** ninguém trabalha, só quem for escalado para o feriado. Para escalar, abra **Feriados** e clique no botão **Escalar** do feriado: marque os funcionários, confira o horário e veja a prévia antes de salvar. Também dá para ajustar o dia de cada um no **Calendário**.
- **Segue a escala:** o feriado é um dia como os outros, e trabalha quem a escala põe naquele dia. Para dar folga, ajuste o dia no **Calendário**.

Se alguém bater o ponto num feriado de folga sem ter sido escalado, o dia mostra o alerta **Trabalho em feriado sem escala** e o caso aparece em **Pendências**. O botão **Resolver** abre o feriado com esses funcionários já marcados para escalar. Se a batida foi um engano, desconsidere-a em **Registros de ponto**. O cálculo do dia não muda ao escalar depois.

Enquanto nada for escolhido, o feriado segue a escala.

Um feriado pode ter uma regra diferente da regra da empresa, no campo **Escala no feriado** do próprio feriado, e um **Horário de funcionamento**, que preenche o horário ao escalar os funcionários.

A folga do feriado não conta como descanso semanal: a lei garante os dois (Lei 605/1949, art. 1º). O ponto facultativo e a escala 12x36 com os feriados compensados sempre seguem a escala.

## O feriado trabalhado

**Feriado trabalhado** diz como são tratadas as horas de quem trabalha num feriado cadastrado em **Feriados**:

- **Hora extra pelas faixas do feriado:** as horas viram horas extras pelos adicionais de feriado.
- **Crédito de uma folga no banco de horas:** o feriado trabalhado vale um dia de folga no banco, qualquer que seja o tempo trabalhado. O dia é o da escala do funcionário ou uma duração fixa.
- **Pagamento em dobro:** as horas são pagas a 100%, quaisquer que sejam os adicionais. É o que a lei prevê sem folga compensatória (Lei 605/1949, art. 9º).

**Limite de horas no feriado:** quando preenchido, a central de pendências avisa do feriado em que a escala do funcionário passa dele. Com **Escala no feriado** em **Folga**, isso só acontece com quem foi escalado. No comércio, o trabalho no feriado depende da convenção coletiva e da lei municipal.

## A rescisão

Na rescisão, o saldo positivo do banco é pago como hora extra (CLT, art. 59, § 3º). A lei não trata do saldo negativo: a convenção costuma descontá-lo só em alguns motivos de desligamento, como o pedido de demissão e a dispensa por justa causa. Em **Descontar o saldo negativo na rescisão**, marque os motivos em que ele é descontado. Nos outros, ele é zerado.

## Os recursos opcionais

Cada versão liga ou desliga:

- **Registro de ponto por exceção:** o dia de trabalho sem batida vale como cumprido pela escala, e a falta é registrada em **Registros de Ponto**. Depende de acordo individual escrito ou coletivo (CLT, art. 74, § 4º).
- **Trabalho noturno:** o trabalho urbano das 22:00 às 05:00, com a hora de 52min30s e um adicional de pelo menos 20% (CLT, art. 73).
- **Pausas remuneradas:** as pausas curtas de café e lanche que a empresa concede além da lei e que contam como trabalhadas (TST, Súmula 118).

## Exemplos de práticas comuns

**Horas extras compensadas em folga, por convenção coletiva.** Destino **Banco de horas**, base **Acordo ou convenção coletiva** e o prazo da convenção. Se a convenção paga as horas de domingo e feriado, use **Pagamento dos adicionais escolhidos, o resto no banco** e marque como pagos os adicionais de 100%.

**Horas extras compensadas no mesmo mês, sem convenção.** Destino **Banco de horas**, base **Acordo individual, tácito ou escrito, no mesmo mês**. A hora não compensada até o fim do mês é paga.

**Horas extras sempre pagas.** Destino **Pagamento pelos adicionais** e falta injustificada **Descontar do salário**, que é o regime da lei sem convenção.

**Feriado trabalhado compensado com um dia de folga.** Feriado trabalhado **Crédito de uma folga no banco de horas**, com o dia da escala do funcionário. A folga não tirada até o prazo do banco é paga em dobro.

**Feriado trabalhado pago pela convenção.** Feriado trabalhado **Hora extra pelas faixas do feriado**, com os adicionais de feriado da convenção nos [adicionais de hora extra](./adicionais-de-hora-extra.md).

## Uma mudança no regime

Uma mudança numa versão vale para o cálculo de todos os dias dela, inclusive os que já passaram. Os períodos já fechados do banco de horas mantêm os valores do fechamento. Para mudar só daqui para a frente, crie uma versão nova.

As tolerâncias e os limites dos alertas ficam nas [regras da jornada](./regras-da-jornada.md).
