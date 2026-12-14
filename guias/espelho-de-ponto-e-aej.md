# Espelho de Ponto e AEJ

A Portaria 671/2021 pede dois documentos do programa que trata o ponto:

- **Espelho de Ponto:** o relatório de cada funcionário, com as batidas do relógio e as tratadas (incluídas e desconsideradas), separadas e com o motivo. O funcionário precisa ter acesso a ele pelo menos uma vez por mês (art. 84).
- **Arquivo Eletrônico de Jornada (AEJ):** o arquivo da empresa no leiaute do Anexo VI, assinado com um certificado digital (arts. 83 e 86).

O auditor fiscal pode pedir os dois, com um prazo de pelo menos 2 dias (art. 85).

## Tratando as batidas

Uma batida esquecida ou errada é tratada em **Registros de Ponto**, no menu do dia (os três pontinhos), em **Tratar batidas**:

- **Incluir batida:** informe a data, o horário e o motivo (por exemplo, "Esqueceu de bater a saída").
- **Desconsiderar:** uma batida do relógio que não deve contar (duplicada ou de outra pessoa) é desconsiderada, com o motivo. Ela sai da jornada, mas continua no espelho e no AEJ, e pode ser restaurada.
- Uma batida incluída pode ser editada ou removida. Uma batida do relógio nunca é alterada nem removida.
- **Intervalo pré-assinalado:** quando a versão da escala tem essa opção e o funcionário bate só a entrada e a saída, o espelho mostra os horários do intervalo com `P`, e o AEJ, com a fonte `P`. Eles não são batidas. Se o intervalo real foi diferente, inclua as batidas dele, que valem no lugar do pré-assinalado. Se não houve intervalo nenhum, use "Marcar intervalo como não concedido" no menu do dia de **Registros de Ponto**: o espelho mostra "Intervalo não concedido" nas ocorrências, e o intervalo sai do AEJ.
- **Registro por exceção:** quando o regime de jornada tem essa opção, o dia de trabalho sem batida vale como cumprido pela escala. O espelho mostra os horários da escala com `X` e "Cumprido pela escala" nas ocorrências, e o AEJ, com a fonte `X`. Se o funcionário faltou, use "Registrar falta" no menu do dia de **Registros de Ponto**. Nas férias e nos afastamentos, cadastre a justificativa.

As batidas de um período fechado no Relatório de Horas não podem ser tratadas: reabra o período antes.

## Baixando o Espelho de Ponto

Em **Espelho de Ponto**, escolha o período e o funcionário (ou todos) e clique em **Baixar espelho**. O PDF traz cada funcionário numa página, com espaço para as assinaturas.

O funcionário baixa o espelho do mês na página dele, em **Baixar espelho do mês**.

## Colhendo a assinatura pelo Meu Ponto

Em vez de imprimir e colher as assinaturas no papel, envie o espelho em **Assinaturas do Espelho**: escolha um mês que já terminou, confira os funcionários marcados (todos, por padrão) e clique em **Enviar**. Só recebe quem tem acesso ao Meu Ponto. Cada funcionário vê o mês na página dele, baixa o espelho e responde **Concordo** ou **Discordo**, com um comentário que você vê na mesma página e nas **Pendências**.

Se você tratar uma batida ou lançar uma justificativa do mês depois da resposta, o mês volta para o funcionário responder de novo. O espelho de um mês com que o funcionário concordou traz "Assinado eletronicamente pelo trabalhador" com a data, a hora e um código que identifica os dados assinados, no lugar da linha de assinatura dele.

## Conferindo o período com a evolução de horas

Para conferir o mês de todos os funcionários de uma vez, escolha **Evolução de horas** no campo **Modelo** de **Espelho de Ponto** e clique em **Baixar evolução de horas**. O PDF, em paisagem, traz cada funcionário com os dias em colunas (de 16 em 16) e, nas linhas, as marcações que contam na jornada (as incluídas com `I`, as pré-assinaladas com `P` e as da escala no registro por exceção com `X`), a ocorrência do dia (folga, feriado ou justificativa), a carga, as horas trabalhadas, as faltas, os atrasos, as saídas antecipadas, as extras e o noturno por percentual, com o total do período no fim. É um relatório de conferência: ele não substitui o Espelho de Ponto, que é o documento que o funcionário assina.

## Gerando o AEJ

O AEJ precisa de três coisas:

1. **O certificado digital A1 da empresa** (e-CPF ou e-CNPJ da ICP-Brasil, arquivo `.pfx` ou `.p12`). Em **Configurações › Empresa**, na seção **Certificado digital**, escolha o arquivo, informe a senha e o e-mail do responsável pelo programa e clique em **Salvar certificado**. A seção mostra o titular e a validade. Quando o certificado for renovado, envie o novo do mesmo jeito.
2. **O CPF de cada funcionário do período**, cadastrado em **Funcionários**.
3. **O número de fabricação de cada relógio com batidas no período**, que o agente de sincronização lê na primeira sincronização de cada relógio. Depois de uma troca de relógio, o AEJ lista o relógio anterior e o atual, cada batida com o seu. **Configurações › Relógio de ponto** mostra os relógios da empresa.

Depois, em **Espelho de Ponto**, escolha o período e clique em **Baixar AEJ**. O arquivo `.zip` traz o AEJ (`.txt`) e a assinatura digital dele (`.p7s`). Entregue os dois juntos e sem alterar nada: qualquer mudança no `.txt` invalida a assinatura.

> [!WARNING]
> O certificado digital assina documentos em nome da empresa. Envie o arquivo só pelo Easy Ponto, nunca por e-mail ou mensagem, e troque a senha se ela vazar.

## Relatório da Contabilidade

Em **Relatório da Contabilidade**, escolha o período (o mesmo do Relatório de Horas) para ver, por funcionário, as horas extras a pagar por adicional, as faltas descontadas, os descansos semanais perdidos, as horas noturnas, o intervalo suprimido, o sobreaviso, a prontidão e o desconto da rescisão. Clique em **Baixar planilha** para enviar o relatório à contabilidade em `.xlsx`, ou em **Imprimir**. Enquanto o período não for fechado no Relatório de Horas, os valores podem mudar.
