## ADDED Requirements

### Requirement: Matriz de recursos por plano alimentada pela API
A página de planos SHALL renderizar uma matriz com uma coluna por plano ativo e uma linha por recurso (links por mês, publicações por mês, gerações de IA por mês, acesso à API, membros de equipe, modo automático), com valores lidos de `GET /payments/plans`. Recurso não incluído SHALL aparecer riscado e com texto acessível "Não incluído"; incluído, com "Incluído". Nenhum preço ou limite SHALL ser digitado no código.

#### Scenario: Recurso não incluído
- **WHEN** a API devolve um plano com `apiEnabled: false`
- **THEN** a célula de API desse plano mostra o texto "Não incluído" (riscado) e não depende só de cor ou ícone

#### Scenario: Valores vêm da API
- **WHEN** a API devolve `maxPublicationsPerMonth: 7` num plano de teste
- **THEN** a célula mostra 7 e o literal não existe em `components/`

#### Scenario: Limite nulo
- **WHEN** um limite vem `null`
- **THEN** a célula mostra "Ilimitado" localizado

### Requirement: Selo editorial e CTA por plano
Cada plano SHALL ter um CTA próprio: "Começar grátis" para `/register` no plano FREE e "Assinar" para os pagos. Um selo "Recomendado" PODE marcar um único plano; o rótulo "mais vendido" SHALL NOT ser usado sem dado real de vendas.

#### Scenario: CTA do plano gratuito
- **WHEN** a matriz renderiza o plano FREE
- **THEN** o CTA leva a `/register` e o texto é o mesmo de `Nav.ctaPrimary`

#### Scenario: Sem "mais vendido"
- **WHEN** o teste varre os 7 idiomas da seção de planos
- **THEN** nenhum texto equivale a "mais vendido"

### Requirement: Modo automático exposto na API de planos
`GET /payments/plans` SHALL incluir `automaticModeEnabled` por plano para a matriz.

#### Scenario: Campo na resposta
- **WHEN** um visitante chama `GET /payments/plans`
- **THEN** cada plano traz `automaticModeEnabled` booleano
