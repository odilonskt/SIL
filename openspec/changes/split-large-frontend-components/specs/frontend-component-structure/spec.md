## ADDED Requirements

### Requirement: Componentes de entrada mantêm caminho, export e props
`ConnectionFormDialog`, `AutomationWizard`, `RegisterForm`, `ProductsList` e a rota `/status` SHALL continuar
disponíveis no mesmo caminho de arquivo, com o mesmo nome de export e as mesmas props, de modo que nenhum importador
precise mudar.

#### Scenario: Importadores intactos
- **WHEN** a divisão termina
- **THEN** `git diff --stat` não mostra alteração em `connections-section.tsx`, `automations-page.tsx`,
  `app/register/page.tsx`, `app/products/page.tsx` nem `app/admin/products/page.tsx`

#### Scenario: Rota de status
- **WHEN** se abre `/status`
- **THEN** `app/status/page.tsx` ainda tem o `export default` da página e só monta componentes importados de
  `components/status/`

### Requirement: Cada arquivo resultante tem uma responsabilidade
Cada arquivo criado pela divisão SHALL ter uma única responsabilidade entre: esquema e regras puras, hook de dados,
formulário, ou apresentação. A divisão SHALL ser decidida por responsabilidade, sem meta de número de linhas.

#### Scenario: Lógica pura fora do JSX
- **WHEN** se abre o arquivo que monta a credencial de conexão, o payload de campanha ou a força de senha
- **THEN** ele não importa React, não contém JSX e exporta funções puras

#### Scenario: Apresentação sem chamada de API
- **WHEN** se abre um arquivo de passo do assistente, de cartão de estatística ou de paginação
- **THEN** ele não importa `@/lib/api`

### Requirement: Lógica extraída tem teste
Toda função pura e todo hook extraído SHALL ter teste colocado ao lado (`*.test.ts` ou `*.test.tsx`), escrito antes da
extração e passando contra o código antigo e o novo.

#### Scenario: Credencial por plataforma
- **WHEN** `buildConnectionCredential` recebe dados válidos de cada uma das 11 plataformas
- **THEN** devolve a credencial com os campos esperados daquela plataforma

#### Scenario: Campo obrigatório ausente
- **WHEN** `buildConnectionCredential` recebe `TELEGRAM` sem `chatId`
- **THEN** devolve o erro `Informe o token do bot e o chat ID` e nenhuma credencial

#### Scenario: Payload da campanha
- **WHEN** `toCampaignPayload` recebe `intervalMinutes: "15"` e `minPrice: ""`
- **THEN** o payload tem `intervalMinutes: 15` e `minPrice` indefinido

#### Scenario: Força da senha
- **WHEN** `checkPasswordStrength` recebe `abc`, `Abcdefg1` e `Senha@123`
- **THEN** devolve 20, 80 e 100, e o rótulo é `Fraca`, `Forte` e `Forte`

### Requirement: O comportamento observável não muda
Os componentes divididos SHALL fazer as mesmas chamadas à API (mesmos métodos, caminhos, parâmetros e ordem), exibir
os mesmos textos e manter os mesmos atributos de acessibilidade de antes da divisão.

#### Scenario: Salvar e ativar com falha na ativação
- **WHEN** o usuário conclui o assistente com "salvar e ativar" e o `PATCH /campaigns/:id/activate` falha
- **THEN** a campanha fica salva como rascunho, aparece o aviso `A automação foi salva como rascunho, mas não pôde ser
  ativada: ...`, `onCreated` é chamado e o diálogo fecha

#### Scenario: Busca de produtos com debounce
- **WHEN** o usuário digita na busca de `ProductsList`
- **THEN** `GET /products` só é chamado 400 ms depois da última tecla, com `search` e `page: 1`

#### Scenario: Exclusão de produto
- **WHEN** o usuário confirma a exclusão de um produto
- **THEN** `DELETE /products/:id` é chamado e a lista é recarregada; se o usuário cancela a confirmação, nada é chamado

#### Scenario: Inscrição na página de status
- **WHEN** o usuário envia um e-mail no formulário de inscrição
- **THEN** `POST /status/subscribe` é chamado com `{ email }`

#### Scenario: i18n e acessibilidade
- **WHEN** a divisão termina
- **THEN** `git diff --stat -- packages/frontend/messages` não mostra alteração e os testes dos componentes de entrada
  localizam os controles por papel e nome acessível como antes

### Requirement: As verificações do frontend passam
Depois de cada arquivo dividido, `type-check`, `test`, `lint` e `build` de `packages/frontend` SHALL passar.

#### Scenario: Suíte do pacote
- **WHEN** se executam `type-check`, `test`, `lint` e `build` em `packages/frontend`
- **THEN** os quatro terminam com código de saída 0
