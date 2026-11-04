## ADDED Requirements

### Requirement: Menu lateral agrupado por tarefa
O menu do shell logado SHALL agrupar os itens em Divulgar, Encontrar ofertas, Minha operação, Conta e Ajuda, com rótulos vindos do i18n (7 idiomas) e SHALL listar apenas rotas que existem. Itens de funções ainda não entregues SHALL ser omitidos, não exibidos como "em breve".

#### Scenario: Grupos e navegação por teclado
- **WHEN** o teste renderiza `app-sidebar` em pt
- **THEN** há grupos nomeados (cada um com título ou `aria-label`), o item da rota atual tem `aria-current="page"` e todos os links são alcançáveis por Tab

#### Scenario: Sem link morto
- **WHEN** o teste compara os `href` do menu com as rotas de `src/app`
- **THEN** todo `href` corresponde a uma página existente

#### Scenario: Rótulos traduzidos
- **WHEN** a locale é `en`
- **THEN** os rótulos dos grupos vêm de `messages/en.json`, sem string fixa em português no componente

### Requirement: Tema e idioma no shell logado
O shell logado SHALL oferecer seletor de tema e de idioma reutilizando `theme-toggle-button` e `language-switcher`.

#### Scenario: Trocar tema
- **WHEN** o usuário aciona o seletor de tema no shell
- **THEN** a classe de tema do documento muda e a escolha persiste ao recarregar

### Requirement: Banner de opt-in de push com consentimento explícito
O banner SHALL aparecer só se o backend de push (#192) estiver disponível e o navegador suportar, SHALL pedir permissão apenas após clique em "Ativar", e SHALL poder ser dispensado sem pedir permissão.

#### Scenario: Sem pedir permissão sozinho
- **WHEN** o shell carrega
- **THEN** `Notification.requestPermission` não é chamado

#### Scenario: Dispensar
- **WHEN** o usuário clica em "Agora não"
- **THEN** o banner some e não reaparece na mesma sessão
