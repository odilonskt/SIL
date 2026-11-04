## ADDED Requirements

### Requirement: Falha de rede com mensagem clara e retry
As rotas `/products` e `/affiliate-links` SHALL, quando a API estiver inacessível, mostrar "Não foi possível conectar ao servidor." em `LoadError` com o botão "Tentar novamente", sem overlay de erro do Next e sem tratar a falha como lista vazia.

#### Scenario: Erro de rede em produtos
- **WHEN** `api.get("/products")` rejeita com `Network Error` e a lista é renderizada
- **THEN** aparece "Não foi possível conectar ao servidor." e o botão "Tentar novamente", e "Nenhum produto encontrado." não aparece

#### Scenario: Erro de rede em links
- **WHEN** `api.get("/affiliate-links")` rejeita com `Network Error`
- **THEN** aparece a mesma mensagem e o botão, e o estado vazio de links não aparece

#### Scenario: Retry refaz a busca
- **WHEN** o usuário clica em "Tentar novamente" e a API passa a responder
- **THEN** a rota chama a API de novo e mostra os dados, sem a mensagem de erro

#### Scenario: Sem overlay com o backend fora do ar
- **WHEN** `yarn dev:frontend` roda sem backend e o usuário logado abre `/products` e `/affiliate-links`
- **THEN** o overlay "Console AxiosError: Network Error" não aparece em nenhuma das duas

### Requirement: Lista de links em hook e subcomponentes
`/affiliate-links` SHALL separar a carga em `use-affiliate-links.ts` e a apresentação em subcomponentes (lista de links e cartões de analytics), com skeleton no carregamento e estado vazio com chamada para criar o primeiro link, preservando copiar link e contagem de cliques.

#### Scenario: Carregamento
- **WHEN** as chamadas de links e analytics estão pendentes
- **THEN** o skeleton é exibido no lugar da lista

#### Scenario: Estado vazio
- **WHEN** `/affiliate-links` responde `[]`
- **THEN** aparece "Você ainda não gerou nenhum link de afiliado." com botão que abre o formulário de gerar link

#### Scenario: Sucesso preservado
- **WHEN** a API retorna links e analytics
- **THEN** cada link mostra marketplace, URL curta e cliques, e "Copiar" grava `shortUrl` na área de transferência

#### Scenario: Carga fora do componente
- **WHEN** se lê `affiliate-links-list.tsx` após a mudança
- **THEN** ele não contém `useEffect` de carga nem as chamadas `api.get` de links/analytics, que vivem em `use-affiliate-links.ts`

### Requirement: Produtos com vazio, filtros no servidor e feedback de ações
`/products` SHALL distinguir lista vazia sem filtro (com chamada para cadastrar o primeiro produto) de filtro sem resultado, enviar busca, categoria e página como query ao backend (nunca filtrar no cliente) e informar sucesso ou erro de excluir e ativar/aprovar.

#### Scenario: Vazio sem filtro
- **WHEN** `/products` responde `products: []` sem busca nem categoria
- **THEN** aparece um convite para cadastrar o primeiro produto com botão que abre o formulário

#### Scenario: Filtro vai ao backend
- **WHEN** o usuário escolhe uma categoria ou muda de página
- **THEN** `api.get("/products")` é chamado com `category`/`page` em `params` e a lista renderizada é a resposta, sem filtro local

#### Scenario: Feedback de exclusão
- **WHEN** o usuário confirma excluir e o DELETE conclui
- **THEN** a lista recarrega e uma mensagem de sucesso é anunciada; se o DELETE falhar, aparece o erro e a lista é mantida

#### Scenario: Feedback de ativar
- **WHEN** o admin ativa/aprova um produto e o PATCH conclui
- **THEN** a lista recarrega e uma mensagem de sucesso é anunciada
