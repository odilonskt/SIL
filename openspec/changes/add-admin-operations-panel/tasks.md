## 1. Backend: fundação e fases 1 e 4 (serviço, receita, extrato) — executor: backend

- [ ] 1.1 Testes primeiro: USER 403, SUPPORT/ANALYST 403 em valores, papel no corpo ignorado, `AuditLog` em cada consulta. Verificar com `powershell -Command "yarn --cwd packages/backend test admin-operations"`
- [ ] 1.2 Módulo `admin-operations` com `@Roles`, DTOs e `select` explícito (reusa #109 para MRR/churn/saúde, sem duplicar). Verificar com `powershell -Command "yarn --cwd packages/backend type-check"`
- [ ] 1.3 Extrato por cliente e período + CSV com prefixo `'` em `= + - @`, período máximo, 404 para cliente inexistente, BRL rotulado. Verificar com `powershell -Command "yarn --cwd packages/backend test admin-operations"`
- [ ] 1.4 Variáveis novas (limites) em `src/config/env.schema.ts`. Verificar com `powershell -Command "yarn --cwd packages/backend type-check"`

## 2. Backend: logs (fase 2) — executor: backend

- [ ] 2.1 Testes primeiro: IP mascarado fora de ADMIN, sem `metadata`/corpo/segredo, paginação limitada. Verificar com `powershell -Command "yarn --cwd packages/backend test admin-operations"`
- [ ] 2.2 Busca paginada e filtrada em `AuditLog`, `RequestLog`, `ApiKeyRequestLog` + função única de máscara; migration nova de índices (`createdAt`, `endpoint`). Verificar com `powershell -Command "yarn --cwd packages/backend test admin-operations"`

## 3. Backend: clientes e reenvio (fases 3 e 5) — executor: backend

- [ ] 3.1 Clientes e ajuste de assinatura via #111 (referenciar, não duplicar); 404 e 403 testados. Verificar com `powershell -Command "yarn --cwd packages/backend test admin-operations"`
- [ ] 3.2 Testes primeiro: limite de reenvio (429), 1 cliente por vez (400 em lista), destinatário só do cadastro, `AuditLog` por tentativa. Verificar com `powershell -Command "yarn --cwd packages/backend test admin-operations"`
- [ ] 3.3 Reenvio de recibo/extrato pela camada de e-mail (#164/#165/#166/#313). Verificar com `powershell -Command "yarn --cwd packages/backend test"`

## 4. Frontend — executor: frontend

- [ ] 4.1 Seções de bots, logs, clientes e extrato em `app/admin/` (junto de #139), tokens de cor, foco e teclado, estado vazio/carregando/erro reais, BRL rotulado, sem seção de nota fiscal. Verificar com `powershell -Command "yarn --cwd packages/frontend test"`
- [ ] 4.2 Textos nos 7 idiomas em `packages/frontend/messages/`. Verificar com `powershell -Command "yarn --cwd packages/frontend test"`
- [ ] 4.3 Tipos e build. Verificar com `powershell -Command "yarn type-check"`

## 5. QA — executor: qa

- [ ] 5.1 Aceite dos cenários da spec (papéis, auditoria, máscara de IP, CSV, limite de reenvio, 404) e smoke em navegador. Verificar com `powershell -Command "yarn test"`

## 6. Security — executor: security

- [ ] 6.1 Revisar pagamentos, PII, ação administrativa, mascaramento, CSV e limite de reenvio. Verificar com `powershell -Command "yarn --cwd packages/backend lint:check"`

## 7. Reviewer — executor: reviewer

- [ ] 7.1 Revisão final de `select` explícito, auditoria em toda ação e fora de escopo respeitado. Verificar com `powershell -Command "yarn build"`

## 8. Clientes: métricas (#813) — executor: backend, depois frontend

- [x] 8.1 Testes primeiro: 403 fora de ADMIN, `period` fora de {7,30,90} e `limit>50` → 400, contagens, por plano, `AuditLog` sem termo de busca, cache só de agregados, cancelados/conversão `available:false`. Verificar com `powershell -Command "yarn --cwd packages/backend test --testPathPatterns=admin-customers"`
- [x] 8.2 Serviço com `count`/`groupBy`, `select` explícito, TTL curto em `src/config/env.schema.ts`. Verificar com `powershell -Command "yarn --cwd packages/backend type-check"`
- [ ] 8.3 (frontend) Tela de métricas e lista com busca e filtros, "indisponível" para as duas métricas pendentes, 7 idiomas. Verificar com `powershell -Command "yarn --cwd packages/frontend test"`
- [ ] 8.4 Futuras, fora desta entrega: #815 (região) e #817 (marketplaces/canais). Verificar com `powershell -Command "openspec validate add-admin-operations-panel --strict"`
