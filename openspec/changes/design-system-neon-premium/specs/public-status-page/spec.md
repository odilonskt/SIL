## ADDED Requirements

### Requirement: Latência medida no navegador, com rótulo honesto
`/status` SHALL medir o tempo de ida e volta de cada `GET /status` com `performance.now()` e SHALL mostrar o valor
arredondado para dezenas de ms, com o rótulo "Latência da API medida do seu navegador" (traduzido). Enquanto não houver
medida, SHALL mostrar "Verificando". Em falha de rede, SHALL NOT mostrar número.

#### Scenario: Primeira medida
- **WHEN** o teste de `/status` simula `GET /status` respondendo em 137 ms
- **THEN** a página mostra "~140 ms" ao lado do rótulo de latência do navegador

#### Scenario: Falha de rede
- **WHEN** a requisição falha sem resposta
- **THEN** o bloco de latência não mostra número e o cartão de erro existente aparece

### Requirement: Integrações só com dado do backend
O bloco "Integrações" SHALL ser renderizado só quando `GET /status/integrations` responder 200 no contrato de
`design.md` D6. Com 404, erro ou endpoint inexistente, o bloco SHALL ficar ausente. O cliente SHALL NOT assumir
"operacional" por padrão. O estado `unknown` SHALL aparecer como "Sem dados".

#### Scenario: Endpoint ainda não existe
- **WHEN** `GET /status/integrations` responde 404
- **THEN** a página não mostra o título "Integrações" nem nenhum item de integração

#### Scenario: Integração degradada
- **WHEN** o endpoint devolve `{ key: "telegram", status: "degraded" }`
- **THEN** o item mostra ícone de aviso e o texto "Instável", sem número de erros

### Requirement: Nada interno exposto
`/status` SHALL mostrar só estado por componente, horário da verificação, latência do navegador e incidentes publicados
por admin. SHALL NOT mostrar hostname, IP, versão, mensagem de erro do servidor, fila, contagem de usuários ou histórico
de disponibilidade que o backend não forneça.

#### Scenario: Sem uptime inventado
- **WHEN** se lê o código de `src/app/status` e `src/components/status`
- **THEN** não existe porcentagem de disponibilidade nem gráfico histórico calculado ou fixo no cliente
