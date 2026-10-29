## ADDED Requirements

### Requirement: Os controles do carrossel de marketplaces têm nome acessível
Em `MarketplaceCarousel`, os quatro botões só com ícone (anterior e próximo, no desktop e no móvel) SHALL ter
`aria-label` em português ("Marketplaces anteriores" e "Próximos marketplaces"), e cada indicador SHALL ter nome que
informe a posição ("Ir para o grupo N de M") e `aria-current="true"` no indicador ativo. Os ícones dos botões SHALL ser
decorativos (`aria-hidden`).

#### Scenario: Botões anterior e próximo
- **WHEN** `MarketplaceCarousel` é renderizado
- **THEN** existem botões com o nome "Marketplaces anteriores" e "Próximos marketplaces" (dois de cada, um par visível
  por viewport via CSS), e nenhum botão sem nome

#### Scenario: Indicadores
- **WHEN** o carrossel tem M posições e a posição atual é a primeira
- **THEN** existem M botões de indicador com os nomes "Ir para o grupo 1 de M" até "Ir para o grupo M de M", e só o
  primeiro tem `aria-current="true"`

#### Scenario: Indicador aciona a posição
- **WHEN** a pessoa aciona o indicador "Ir para o grupo 3 de M"
- **THEN** `aria-current="true"` passa para ele e a reprodução automática é pausada (comportamento atual preservado)

#### Scenario: Nenhum botão sem nome
- **WHEN** se consultam os botões do carrossel por papel e nome
- **THEN** nenhum `button` tem nome acessível vazio

### Requirement: Os filtros do log de bots têm nome acessível e o erro do log é limitado
Em `BotsAdminPage`, o seletor de plataforma SHALL ter o nome "Filtrar por plataforma" e o de status "Filtrar por status".
O texto `errorMessage` de um log SHALL ser exibido com no máximo 200 caracteres.

#### Scenario: Filtros nomeados
- **WHEN** `BotsAdminPage` é renderizado para um admin
- **THEN** há um `combobox` chamado "Filtrar por plataforma" e outro chamado "Filtrar por status"

#### Scenario: Erro de publicação curto
- **WHEN** um log tem `errorMessage: "Credencial de Telegram inválida"`
- **THEN** a linha mostra "Erro: Credencial de Telegram inválida"

#### Scenario: Erro de publicação longo
- **WHEN** um log tem `errorMessage` com 500 caracteres
- **THEN** a linha mostra no máximo 200 caracteres do texto (com reticências) e não o texto inteiro

### Requirement: A nota por estrelas funciona por teclado e tem foco visível
`StarRatingInput` SHALL ser um grupo de rádios acessível por teclado: Tab entra no grupo em um único item, as setas
(esquerda/direita e cima/baixo) movem e selecionam a nota, o item focado SHALL ter indicador de foco visível usando token
semântico (`ring`), e o nome de cada opção SHALL continuar "N estrela(s)". Com `disabled`, nenhuma opção SHALL poder ser
alterada. A interface do componente (`value`, `onChange`, `disabled`) SHALL ser preservada, e o grupo SHALL ser feito sem
dependência nova.

#### Scenario: Nomes e estado
- **WHEN** `StarRatingInput` é renderizado com `value={3}`
- **THEN** existe um grupo chamado "Nota" com cinco rádios ("1 estrela", "2 estrelas"... "5 estrelas") e o de "3 estrelas"
  está marcado

#### Scenario: Setas mudam a nota
- **WHEN** o foco está no rádio marcado ("3 estrelas") e a pessoa pressiona seta para a direita
- **THEN** `onChange` é chamado com `4`

#### Scenario: Foco visível
- **WHEN** um rádio recebe foco por teclado
- **THEN** o rótulo dele tem a classe de anel de foco (`ring-2` com `ring-ring`) e a classe sai quando o foco sai

#### Scenario: Desabilitado
- **WHEN** `disabled` é verdadeiro
- **THEN** todos os rádios estão desabilitados e pressionar setas não chama `onChange`

#### Scenario: Chamador inalterado
- **WHEN** se compara o diff com a base
- **THEN** `feedback-form-dialog.tsx` não aparece alterado
