# Regras da jornada

As regras da jornada dizem quanto de diferença nas batidas o Easy Ponto releva e a partir de quando ele avisa de um intervalo curto, de um descanso curto ou de horas extras demais. Elas ficam em **Configurações > Regras da jornada** e valem para todos os funcionários da empresa.

Uma empresa nova começa com os valores da CLT. Altere só o que a convenção ou o acordo coletivo da empresa prevê de outro jeito, e confirme os valores com a contabilidade.

## As tolerâncias

A tolerância é a pequena diferença entre a batida e o horário da escala que não conta como atraso nem como hora extra.

- **Tolerância por batida:** a diferença em cada batida. Pela CLT, 5 minutos.
- **Tolerância por dia:** a soma das diferenças do dia. Pela CLT, 10 minutos.

Por exemplo, numa escala de `08:00` às `12:00` e de `13:00` às `17:00`, com os valores da CLT:

- Quem bate `08:04`, `12:00`, `13:00` e `17:00` não tem atraso: o dia vale como o da escala.
- Quem bate `08:04`, `12:03`, `13:03` e `17:03` soma 13 minutos de diferença, mais que os 10 do dia. Aí nenhuma diferença é relevada, e o dia conta pelas batidas.

A tolerância vai até 60 minutos. Acima da CLT (CLT, art. 58, § 1º), o app avisa, mas deixa salvar: uma tolerância maior só vale se estiver na convenção ou no acordo coletivo, e a Justiça do Trabalho ainda diverge sobre ela.

## Os limites da jornada

Os limites da CLT que o app confere na escala e nas batidas. Eles nunca impedem um registro: aparecem como alertas em **Registros de Ponto**, em **Expedientes** e na central de pendências.

| Limite                         | Pela CLT | O que a convenção pode mudar                                                          |
| ------------------------------ | -------- | ------------------------------------------------------------------------------------- |
| Intervalo mínimo               | 1 hora   | Reduzir até 30 minutos o intervalo da jornada acima de 6 horas (CLT, art. 611-A, III) |
| Descanso mínimo entre jornadas | 11 horas | Nada: o descanso de 11 horas é da lei (CLT, art. 66)                                  |
| Horas extras máximas por dia   | 2 horas  | Nada: o limite de 2 horas é da lei (CLT, art. 59)                                     |

O intervalo de 15 minutos da jornada de 4 a 6 horas é fixo na lei (CLT, art. 71, § 1º) e não aparece nas regras.

O intervalo não concedido é pago com 50% de adicional, só pelo tempo que faltou (CLT, art. 71, § 4º), e o tempo que faltou no descanso entre jornadas também. O **Relatório de Horas** os mostra à parte, para a contabilidade.

## Os avisos das escalas e das batidas

Os limites que só chamam a atenção, sem mudar o cálculo das horas. Eles ficam fechados em **Avisos das escalas e das batidas**:

- **Pausa máxima:** **Expedientes** avisa quando a pausa da escala passa disso. Começa com 2 horas, o máximo sem acordo (CLT, art. 71).
- **Tempo máximo sem pausa:** **Expedientes** avisa quando um turno passa disso. Começa com 6 horas (CLT, art. 71).
- **Intervalo fora do horário:** **Registros de Ponto** e **Intervalos** avisam quando o intervalo batido começa mais longe que isso do intervalo da escala. Começa com 15 minutos. A CLT pede a duração do intervalo, não o horário, então é só um aviso.
- **Alerta de pausa remunerada longa:** com as pausas remuneradas ligadas no regime de jornada, **Registros de Ponto** avisa da pausa mais longa que isso. Começa com 20 minutos, e a pausa continua paga inteira.
- **Alerta de minutos extras:** **Registros de Ponto** avisa do dia com poucos minutos de hora extra não planejada, em geral de quem bate o ponto um pouco antes da entrada ou depois da saída. Começa com 10 minutos: acima disso, é uma hora extra comum. Os minutos continuam contando como hora extra. Deixe em branco para desligar o alerta.
- **Dias com minutos extras no mês:** a partir de quantos dias com esse alerta no mês o funcionário aparece em **Pendências**, com o total de minutos. Começa com 3 dias.

O limite de horas por dia fica no [regime de jornada](./regime-de-jornada.md), e **Expedientes** usa o mesmo limite.

## Onde encontrar as regras da empresa

As tolerâncias e o intervalo reduzido ficam nas cláusulas da jornada da convenção coletiva do sindicato da categoria, ou do acordo coletivo da empresa, quando ela tem um. A contabilidade costuma ter a convenção em vigor.

Uma mudança nas regras vale para o cálculo de todos os dias, inclusive os que já passaram. Os períodos já fechados do banco de horas mantêm os valores do fechamento.

As horas extras, o banco de horas, as faltas e os feriados ficam no [regime de jornada](./regime-de-jornada.md), e os percentuais das horas extras nos [adicionais de hora extra](./adicionais-de-hora-extra.md).
