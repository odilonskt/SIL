# Spec Delta

## Purpose

Define a estrutura acessível das telas públicas, de autenticação e do shell do dashboard (landmarks, skip link, formulários, nomes acessíveis, foco e contraste), para que teclado e leitor de tela alcancem o mesmo que o mouse.

## ADDED Requirements

### Requirement: Páginas públicas e de autenticação seguem o padrão de teclado, contraste e movimento
Os requisitos de operação por teclado, contraste mínimo de texto e transições com movimento reduzido definidos em `frontend-accessible-motion` SHALL valer também para a Landing, o Login (incluindo o passo de 2FA), o Cadastro e o cabeçalho público, nos temas claro e escuro.

#### Scenario: Login só por teclado
- **WHEN** o usuário percorre o Login usando apenas Tab, Shift+Tab e Enter
- **THEN** todo controle recebe foco visível em ordem lógica e pode ser acionado

#### Scenario: Texto secundário sobre fundo suave
- **WHEN** texto secundário aparece sobre um fundo suave (cartão, área em destaque ou item selecionado)
- **THEN** o contraste é de pelo menos 4.5:1, nos temas claro e escuro

### Requirement: Cada página tem landmarks e um skip link
Cada página desta fatia SHALL ter um único conteúdo principal identificado, regiões de cabeçalho, navegação e rodapé identificadas e, como primeiro elemento focável, um link que leva ao conteúdo principal. O link SHALL ficar visível quando recebe foco.

#### Scenario: Primeiro Tab
- **WHEN** o usuário pressiona Tab ao abrir qualquer página desta fatia
- **THEN** o foco vai para um link "pular para o conteúdo", visível, e ativá-lo move o foco para o conteúdo principal

#### Scenario: Várias navegações
- **WHEN** a página tem mais de uma região de navegação
- **THEN** cada uma tem um nome acessível distinto

### Requirement: Erros de formulário são associados ao campo e anunciados
Quando a validação de um campo falha, o campo SHALL ser marcado como inválido, a mensagem de erro SHALL estar associada a ele e SHALL ser anunciada a leitores de tela. Ao enviar com erros, o foco SHALL ir para o primeiro campo inválido. Todo campo SHALL ter rótulo visível e o tipo de preenchimento automático correto.

#### Scenario: Envio com campo inválido
- **WHEN** o usuário envia o Login com e-mail inválido
- **THEN** o campo é marcado como inválido, a mensagem está associada a ele, é anunciada e o foco vai para o campo

#### Scenario: Erro vindo do servidor
- **WHEN** o servidor recusa as credenciais
- **THEN** a mensagem de erro é anunciada sem exigir que o usuário a procure na tela, e os campos preenchidos são preservados, exceto a senha

#### Scenario: Preenchimento automático
- **WHEN** o navegador oferece preenchimento para e-mail, senha e código de verificação
- **THEN** cada campo declara a finalidade correta de preenchimento

### Requirement: Controles têm nome acessível e estado acessível
Todo controle sem texto visível (botão de ícone, alternador de tema, controle de menu) SHALL ter nome acessível. Estado dinâmico (menu aberto ou fechado, senha visível ou oculta, contagem de notificações não lidas) SHALL ser exposto de forma que leitor de tela o perceba, e SHALL NOT depender só de cor ou de um número desenhado.

#### Scenario: Notificações não lidas
- **WHEN** existem 3 notificações não lidas
- **THEN** o nome acessível do controle de notificações informa a quantidade, e não só "Notificações"

#### Scenario: Mostrar senha
- **WHEN** o usuário aciona o controle de mostrar a senha
- **THEN** o estado do controle (pressionado ou não) é exposto e o nome continua descrevendo a ação

#### Scenario: Status só por cor
- **WHEN** um item tem status indicado por cor (por exemplo, sucesso ou falha)
- **THEN** o status também aparece em texto ou ícone com nome acessível

### Requirement: O indicador de foco é sempre visível
Todo elemento focável por teclado SHALL mostrar um indicador de foco com contraste de pelo menos 3:1 contra o fundo adjacente, nos temas claro e escuro, e SHALL NOT ser removido sem um substituto equivalente.

#### Scenario: Foco no tema claro
- **WHEN** um botão, link ou campo recebe foco por teclado no tema claro
- **THEN** o indicador de foco tem contraste de pelo menos 3:1 contra o fundo

#### Scenario: Foco em campo de texto
- **WHEN** um campo de texto recebe foco
- **THEN** o indicador de foco é distinguível sem depender de cor de borda sutil

### Requirement: Texto novo de interface está no idioma da página
Todo texto visível ou anunciado que esta change adicionar (skip link, nome do menu, nomes acessíveis, mensagens de erro) SHALL estar no idioma ativo da página, e a página SHALL declarar esse idioma. Em telas já traduzidas, o texto novo SHALL existir em todos os idiomas suportados, de modo que a ausência dele não exiba chave de tradução ao usuário.

#### Scenario: Landing em outro idioma
- **WHEN** a Landing é aberta em qualquer idioma suportado
- **THEN** o skip link e o nome do controle de menu aparecem nesse idioma, sem chave de tradução exibida para esses textos

#### Scenario: Tela com texto fixo
- **WHEN** o Login ou o shell do dashboard é aberto
- **THEN** os nomes acessíveis novos estão em português, o mesmo idioma do restante dessa tela
