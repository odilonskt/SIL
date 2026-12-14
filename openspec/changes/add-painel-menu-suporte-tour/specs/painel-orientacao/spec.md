## ADDED Requirements

### Requirement: Menu do painel agrupado na ordem de uso
O menu lateral do painel SHALL mostrar os itens em grupos, nesta ordem: Início, Encontrar ofertas, Divulgar,
Automatizar, Resultados, Conta e Ajuda. Um item restrito a um papel SHALL ficar escondido para quem não tem o papel,
e o acesso à rota SHALL continuar decidido pelo servidor.

#### Scenario: Ordem dos grupos
- **WHEN** um USER abre qualquer tela do painel
- **THEN** o menu mostra os grupos Início, Encontrar ofertas, Divulgar, Automatizar, Resultados, Conta e Ajuda, nesta ordem

#### Scenario: Item de ADMIN escondido
- **WHEN** um USER abre o painel
- **THEN** o item Usuários não aparece no menu

### Requirement: Suporte dentro do painel
A rota `/support` SHALL mostrar atalhos para Tutorial, Documentação, Perguntas frequentes e Central de ajuda, e o
formulário para abrir e acompanhar chamados, sem sair do painel.

#### Scenario: Atalhos e chamados na mesma página
- **WHEN** um usuário logado abre `/support`
- **THEN** vê os 4 atalhos e o formulário de chamados

### Requirement: Tour de boas-vindas que pode ser pulado
Uma conta criada há até 14 dias SHALL ver, ao entrar no painel, um tour de 5 passos sobre como o SIL funciona, até
concluir ou pular. Todos os passos SHALL ter "Pular tutorial"; fechar com Esc ou X SHALL contar como pular. A escolha
SHALL ficar salva no navegador por usuário, e o tour SHALL NOT abrir sozinho de novo para quem concluiu ou pulou.
Conta mais antiga SHALL NOT ver o tour sozinha. O texto SHALL NOT prometer venda nem comissão.

#### Scenario: Conta nova vê o tour
- **GIVEN** uma conta criada há 1 dia que nunca viu o tour
- **WHEN** ela abre o Painel
- **THEN** o tour abre no passo 1 de 5

#### Scenario: Pular não volta
- **WHEN** a pessoa clica em "Pular tutorial" (ou aperta Esc) e depois recarrega a página
- **THEN** o tour não abre de novo

#### Scenario: Conta antiga
- **GIVEN** uma conta criada há 60 dias
- **WHEN** ela abre o Painel
- **THEN** o tour não abre sozinho

#### Scenario: Rever pelo Suporte
- **WHEN** a pessoa clica em "Rever a apresentação" em `/support`
- **THEN** o tour abre no passo 1, mesmo para conta antiga ou que já pulou

### Requirement: Textos do menu, dos atalhos do Suporte e do tour nos 7 idiomas
Os rótulos do menu, os textos da página `/support` fora do formulário de chamados (título, introdução e atalhos) e os
textos do tour SHALL existir nos 7 idiomas (pt, en, es, ja, ko, zh, ar), e os nomes citados no tour SHALL ser os mesmos
rótulos do menu em cada idioma. O formulário de chamados (`HelpForm`) ainda é só em português e fica fora deste
requisito até ser traduzido.

#### Scenario: Chaves presentes em todos os idiomas
- **WHEN** os testes de mensagens rodam
- **THEN** `WelcomeTour`, `SupportPage` e os grupos do `Nav` existem nos 7 arquivos de `messages/`
