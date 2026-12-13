## ADDED Requirements

### Requirement: Endpoint admin de saúde do serviço
`GET /admin/monitoring/health` SHALL exigir papel `ADMIN` e devolver `version`, `uptimeSeconds` (do processo atual) e,
para o banco e o Redis, `{ status: "up" | "down", latencyMs }`, medidos por ping real (`SELECT 1` e `ping` do
`RedisService`, com timeout). O endpoint SHALL NOT chamar o ECS nem qualquer API da AWS, e SHALL NOT exigir permissão
de IAM nova. Falha de uma dependência SHALL NOT virar 500: aparece como `status: "down"`.

#### Scenario: Tudo de pé
- **WHEN** banco e Redis respondem
- **THEN** a resposta é 200 com `database.status = "up"`, `redis.status = "up"`, `latencyMs` numérico, `uptimeSeconds >= 0` e `version`

#### Scenario: Redis fora
- **WHEN** o ping do Redis falha ou excede o timeout
- **THEN** a resposta é 200 com `redis.status = "down"` e o banco continua reportado normalmente

#### Scenario: Versão desconhecida
- **WHEN** `APP_VERSION` não está definida
- **THEN** `version = "desconhecida"` (nunca vazio nem erro)

#### Scenario: Papel insuficiente
- **WHEN** um não admin chama o endpoint
- **THEN** a resposta é 403; sem token, 401; e o `GET /status` público segue como está

#### Scenario: Sem dependência de AWS
- **WHEN** as dependências do serviço de monitoramento são inspecionadas
- **THEN** não há import de `@aws-sdk/*` e `infra/` não muda

### Requirement: Página `/admin/monitoramento` só para admin
A página SHALL ficar sob `app/admin/` (herda `RequireRole roles={["ADMIN"]}` do `admin/layout.tsx`), ter item na
`admin-sidebar.tsx` e exibir os blocos IA e Saúde. A decisão de acesso SHALL ser reforçada no servidor; a checagem do
front é só UX. Os textos SHALL existir nos 7 idiomas (ar, en, es, ja, ko, pt, zh).

#### Scenario: Usuário comum acessa a URL
- **WHEN** um usuário sem papel `ADMIN` abre `/admin/monitoramento`
- **THEN** é tratado como nas outras páginas de `/admin` (sem conteúdo do painel) e as chamadas à API retornam 403

#### Scenario: Bloco Saúde com dependência fora
- **WHEN** `redis.status = "down"`
- **THEN** o bloco mostra "Redis: fora do ar" em texto e ícone (não só cor) e o resto da página continua utilizável

#### Scenario: Uptime por instância
- **WHEN** o bloco Saúde exibe o uptime
- **THEN** ele indica que o valor vale para a instância que respondeu

#### Scenario: Estados de carregamento e erro do bloco Saúde
- **WHEN** a requisição de saúde está em andamento ou falha
- **THEN** o bloco mostra esqueleto ou mensagem de erro com botão de tentar de novo, sem derrubar o bloco IA

#### Scenario: Navegação sem duplicar o admin de clientes
- **WHEN** a sidebar do admin é renderizada com os itens de `feat/admin-metricas-clientes` ("Clientes") e deste change ("Monitoramento")
- **THEN** cada item aparece uma vez, sem rota nem componente repetido entre as duas páginas
