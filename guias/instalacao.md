# Instalação

O Easy Ponto roda na internet, então não há nada a instalar para usar o app: ele abre no navegador de qualquer computador ou celular, dentro ou fora da loja. Na loja, só o agente de sincronização é instalado, num computador na mesma rede do relógio de ponto, para enviar as batidas ao app.

Este guia cobre o primeiro acesso de uma empresa. Quem mantém o Easy Ponto publica o app seguindo o guia de [deploy](./deploy.md) e passa o endereço dele.

## 1. Crie a conta do administrador

Abra `<endereço do app>/entrar`. Na primeira vez, o app mostra a configuração inicial: informe o código de configuração (o `SETUP_TOKEN` que quem publicou o app definiu), o nome da empresa, o seu nome, o seu e-mail e uma senha. Essa página só aparece enquanto não existe nenhuma conta, e é com esse e-mail e essa senha que você entra depois.

## 2. Configure o relógio de ponto

Em `Configurações › Relógio de ponto`, cadastre o modelo, o IP, o login e a senha do relógio de ponto e clique em `Salvar conexão`. A `Visão geral` de `Configurações` mostra os passos do primeiro acesso, com o próximo em destaque. O app não alcança a rede da loja: quem usa esses dados é o agente de sincronização, que os busca no app a cada sincronização. Para o endereço do relógio não mudar, reserve um IP fixo para ele no roteador.

## 3. Instale o agente de sincronização

As batidas chegam pelo agente, que lê o relógio a cada 2 horas: siga o guia do [agente de sincronização](./agente-de-sincronizacao.md) para escolher a data de início, gerar o token e instalar o agente. Depois da primeira sincronização, em `Configurações › Empresa`, clique em `Trazer do relógio` para trazer os dados da empresa. Por fim, em `Configurações › Adicionais de hora extra`, clique em `Definir adicionais` e informe o adicional de cada tipo de dia.

Ao sincronizar os registros de ponto, cada funcionário com um CPF válido cadastrado no relógio ganha uma conta. Ele entra pela aba CPF da página de entrada com a senha padrão: os cinco primeiros dígitos do CPF seguidos do último nome, em minúsculas e sem acentos. No primeiro acesso, o app pede uma senha nova. Se ele esquecer a senha, redefina-a em `Funcionários`.

> [!WARNING]
> Os dados de ponto são dados pessoais dos funcionários (LGPD). Cada pessoa entra com a própria conta: nunca compartilhe a senha de administrador nem o token do agente.

## Próximos passos

- [Agente de sincronização](./agente-de-sincronizacao.md): como o relógio envia as batidas para o Easy Ponto.
- [Atualização](./atualizacao.md): como o app e o agente recebem as versões novas.
- [Backup e restauração](./backup.md): as cópias do banco.
- [Guarda e descarte dos registros de ponto](./guarda-dos-registros.md): por quanto tempo os registros são guardados e como descartar os dados de um ex-funcionário.
