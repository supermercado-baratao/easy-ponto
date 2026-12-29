# Instalação

O Easy Ponto roda na internet, então não há nada a instalar para usar o app: ele abre no navegador de qualquer computador ou celular, dentro ou fora da loja. Na loja, só o agente de sincronização é instalado, num computador na mesma rede do relógio de ponto, para enviar as batidas ao app.

Este guia cobre o primeiro acesso de uma empresa. Quem mantém o Easy Ponto publica o app seguindo o guia de [deploy](./deploy.md) e, como administrador da plataforma, cadastra as empresas.

## 1. Receba o acesso

O administrador da plataforma cadastra a empresa e a conta do proprietário dela, e passa o endereço do app, o e-mail e uma senha temporária. Abra `<endereço do app>/entrar` e entre com eles: no primeiro acesso, o app pede uma senha nova. Se o e-mail já tiver conta no Easy Ponto (de outra empresa), a senha continua a mesma, e a empresa nova aparece no menu de empresas, no alto do menu lateral.

A primeira empresa é diferente: enquanto não existe nenhuma conta, `<endereço do app>/entrar` mostra a configuração inicial, feita por quem publicou o app. Ela pede o código de configuração (o `SETUP_TOKEN` definido na publicação), o nome da empresa, o seu nome, o seu e-mail e uma senha, e essa conta passa a ser a do administrador da plataforma.

### Cadastrar outra empresa

O administrador da plataforma cadastra as próximas empresas pelo menu de empresas, no alto do menu lateral: `Cadastrar empresa` pede o nome da empresa, o nome e o e-mail do proprietário e uma senha temporária, e `Empresas da plataforma` lista as empresas, com o proprietário e a última sincronização de cada uma. Uma empresa nova já recebe os tipos de justificativa, os motivos de batida e as regras da jornada da lei, como a primeira.

> [!NOTE]
> O administrador da plataforma não vê os dados de ponto das empresas que cadastra: só entra numa empresa se o proprietário dela der acesso em `Membros`.

## 2. Configure o relógio de ponto

Em `Configurações › Relógio de ponto`, clique em `Adicionar relógio` e preencha o nome, o modelo, o IP, o login, a senha e a data de início de cada relógio de ponto da empresa. A `Visão geral` de `Configurações` mostra os passos do primeiro acesso, com o próximo em destaque. O app não alcança a rede da loja: quem usa esses dados é o agente de sincronização, que os busca no app a cada sincronização. Para o endereço do relógio não mudar, reserve um IP fixo para ele no roteador.

## 3. Instale o agente de sincronização

As batidas chegam pelo agente, que lê o relógio a cada 2 horas: siga o guia do [agente de sincronização](./agente-de-sincronizacao.md) para gerar o token e instalar o agente. Depois, em `Configurações › Empresa`, informe os dados do empregador. Se o relógio já tem o empregador cadastrado, clique em `Trazer do relógio` depois da primeira sincronização. Se o relógio é novo, preencha os dados, clique em `Salvar` e depois em `Enviar para o relógio`: o agente grava o empregador no relógio. Por fim, em `Configurações › Adicionais de hora extra`, clique em `Definir adicionais` e informe o adicional de cada tipo de dia.

Ao sincronizar os registros de ponto, cada funcionário com um CPF válido cadastrado no relógio ganha uma conta. Ele entra pela aba CPF da página de entrada com a senha padrão: os cinco primeiros dígitos do CPF seguidos do último nome, em minúsculas e sem acentos. No primeiro acesso, o app pede uma senha nova. Se ele esquecer a senha, redefina-a em `Funcionários`.

> [!WARNING]
> Os dados de ponto são dados pessoais dos funcionários (LGPD). Cada pessoa entra com a própria conta: nunca compartilhe a senha de administrador nem o token do agente.

## Próximos passos

- [Agente de sincronização](./agente-de-sincronizacao.md): como o relógio envia as batidas para o Easy Ponto.
- [Atualização](./atualizacao.md): como o app e o agente recebem as versões novas.
- [Backup e restauração](./backup.md): as cópias do banco.
- [Guarda e descarte dos registros de ponto](./guarda-dos-registros.md): por quanto tempo os registros são guardados e como descartar os dados de um ex-funcionário.
