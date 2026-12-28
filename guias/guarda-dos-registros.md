# Guarda e descarte dos registros de ponto

O Easy Ponto guarda todos os registros de ponto: as batidas, as justificativas, as escalas, as férias e o banco de horas de cada funcionário, inclusive dos que já saíram da empresa.

## Por quanto tempo os registros são guardados

Os registros de um funcionário são guardados por **5 anos depois do fim do contrato**: a data do desligamento ou a última batida, o que vier depois. Uma ação trabalhista pode ser ajuizada até 2 anos depois do fim do contrato e cobra os 5 anos antes dela (Constituição Federal, art. 7º, XXIX), e o FGTS e o INSS também olham 5 anos para trás. Esses 5 anos cobrem todos esses casos.

> [!IMPORTANT]
> Esse prazo ainda precisa ser confirmado com a contabilidade ou com um advogado. Até lá, não descarte nenhum dado.

Enquanto o prazo não termina, o app não deixa os dados de ponto do funcionário serem apagados. Em **Funcionários**, a situação de cada desligado mostra até quando os registros são guardados (filtre por "Desligado" para vê-los).

## Descartando os dados de um ex-funcionário

A LGPD pede que os dados pessoais sejam descartados quando não há mais motivo para guardá-los. Depois do prazo de guarda, o editor pode descartar os dados do ex-funcionário:

1. Em **Funcionários**, filtre por "Desligado". A situação de quem já pode ser descartado mostra "Prazo de guarda encerrado".
2. Clique no botão de lixeira do funcionário.
3. Clique em **Baixar o Espelho de Ponto**: o app baixa um `.zip` com um Espelho de Ponto em PDF para cada ano do histórico dele. Guarde essa cópia se a empresa quiser mantê-la.
4. Digite o nome do funcionário e clique em **Descartar**.

O descarte apaga do Easy Ponto o funcionário, as batidas, as justificativas, as escalas, as férias, o banco de horas e o acesso dele ao app (se ele não tiver acesso a outra empresa). Ele **não pode ser desfeito**.

O que não muda:

- **O AFD original do relógio:** o relógio continua com todas as batidas. A sincronização deixa de trazer as batidas descartadas, de cada relógio que a empresa já usou, mas traz as novas, se a pessoa voltar a trabalhar na empresa com o mesmo PIS ou CPF.
- **O cadastro no relógio:** se o funcionário ainda estiver cadastrado no relógio, a próxima sincronização o cria de novo, sem o histórico. Remova-o do relógio antes de descartar.
- **Os backups:** o histórico do Neon guarda os dados até passar da janela de histórico do plano, e cada [backup](./backup.md) feito antes do descarte continua com eles até ser apagado.
- **Os períodos fechados do banco de horas:** o funcionário sai deles, assim como do Relatório da Contabilidade desses períodos.
