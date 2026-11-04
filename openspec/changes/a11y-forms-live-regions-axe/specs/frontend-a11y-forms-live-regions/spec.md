## ADDED Requirements

### Requirement: Erros de campo são associados e anunciados
Os formulários `forgot-password`, `reset-password` e `change-password` SHALL usar `ui/form.tsx`, de modo que cada campo inválido tenha `aria-invalid="true"`, `aria-describedby` apontando para a mensagem de erro, e a mensagem seja anunciada (`role="alert"`), com o foco movido ao primeiro campo inválido no envio.

#### Scenario: E-mail vazio em forgot-password
- **WHEN** o usuário envia `/forgot-password` com o e-mail vazio
- **THEN** o input tem `aria-invalid="true"`, seu `aria-describedby` referencia um elemento com `role="alert"` contendo o erro, e o input recebe o foco

#### Scenario: Senhas divergentes em reset-password e change-password
- **WHEN** a confirmação de senha difere da nova senha e o formulário é enviado
- **THEN** o campo de confirmação tem `aria-invalid="true"` e `aria-describedby` para o erro anunciado, e os campos válidos não têm `aria-invalid="true"`

#### Scenario: Erro corrigido
- **WHEN** o usuário corrige o campo e reenvia
- **THEN** o campo deixa de ter `aria-invalid="true"` e a mensagem some

### Requirement: Regiões dinâmicas usam um único componente live
Resultados que mudam sem navegação (contagem de resultados e carregamento das listas de products, affiliate-links, users, notifications e reports; confirmação de salvar) SHALL ser anunciados por `LiveRegion` (`components/ui/live-region.tsx`), que renderiza `role="status"` com `aria-live="polite"` e `aria-atomic="true"`, presente no DOM antes da mudança; erros continuam em `Alert` (`role="alert"`). Os textos SHALL vir de `messages/*.json`.

#### Scenario: Filtro de lista muda o resultado
- **WHEN** o usuário filtra a lista de produtos e o número de resultados muda
- **THEN** um elemento `role="status"` passa a conter a nova contagem traduzida, sem mover o foco

#### Scenario: Carregamento e salvar
- **WHEN** uma lista está carregando ou um formulário de configurações é salvo com sucesso
- **THEN** a `LiveRegion` correspondente contém o texto de carregando e depois o de confirmação

### Requirement: Skip link usa next-intl em todos os usos
`auth-shell`, `dashboard-shell` e `site-header` SHALL renderizar o `SkipLink` com `useTranslations("Nav")("skipToContent")`, sem texto fixo em português, apontando para `#conteudo-principal`, que existe na mesma página.

#### Scenario: Idioma não pt
- **WHEN** o login ou o dashboard é renderizado com as mensagens `en`
- **THEN** o primeiro link focalizável tem o texto de `Nav.skipToContent` em inglês e o `href` `#conteudo-principal`

### Requirement: Textos novos existem nos 7 idiomas
Toda chave nova desta change SHALL existir em `pt`, `en`, `es`, `ja`, `ko`, `zh` e `ar`, e um teste SHALL falhar se o namespace novo divergir das chaves de `pt.json`.

#### Scenario: Chave ausente
- **WHEN** uma chave do namespace novo falta em qualquer `messages/*.json`
- **THEN** `yarn --cwd packages/frontend test messages` falha apontando o arquivo

### Requirement: Telas da fatia passam em axe automatizado
Um helper Jest SHALL rodar `axe-core` sobre o render, e SHALL existir um teste por tela (login, register, forgot-password, reset-password, change-password, dashboard shell, landing) com zero violações; a regra `color-contrast` fica desligada no jsdom e coberta por `scripts/a11y-audit.js`.

#### Scenario: Tela sem violações
- **WHEN** `yarn --cwd packages/frontend test a11y` roda
- **THEN** cada tela da fatia passa com `violations` vazio

#### Scenario: Regressão
- **WHEN** um erro de campo volta a ser um `<p>` sem associação
- **THEN** o teste da tela falha listando a regra violada

### Requirement: apple-icon usa a marca SIL
`src/app/apple-icon.png` SHALL ser um PNG 180x180 gerado de `public/logos/sil/sil-avatar-v2.svg`, sem o tucano.

#### Scenario: Dimensões e origem
- **WHEN** o arquivo é inspecionado
- **THEN** mede 180x180 e mostra a marca SIL

### Requirement: Dependência react-query v3 removida
`packages/frontend/package.json` SHALL NOT declarar `react-query` (v3); `@tanstack/react-query` v5 permanece.

#### Scenario: Sem referências
- **WHEN** se busca `from "react-query"` em `packages/frontend/src` e `"react-query"` em `package.json`
- **THEN** não há resultado, e `yarn --cwd packages/frontend build` passa
