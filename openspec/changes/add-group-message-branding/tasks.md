## 1. Backend (executor: backend)
- [ ] 1.1 Testes primeiro: DTO/service (https, credencial, tamanhos, formatação, `{link}`, ownership 404, 401), prévia igual ao envio, falha fechada. Verificar com `yarn --cwd packages/backend test --testPathPatterns=channel-signature`
- [ ] 1.2 Schema `brandName`, `brandLink` + migration nova aditiva. Verificar com `yarn --cwd packages/backend prisma:generate` e `yarn --cwd packages/backend type-check`
- [ ] 1.3 DTOs, validação e `resolveForTarget` devolvendo a marca montada; revalidar no envio. Verificar com `yarn --cwd packages/backend test --testPathPatterns=publication-message`
- [ ] 1.4 Prévia `POST /content/preview` com a marca; regressão de composer, campanha, Telegram e Z-API. Verificar com `yarn --cwd packages/backend test --testPathPatterns="content-preview|composer|sales-posts|zapi"`

## 2. Frontend (executor: frontend)
- [ ] 2.1 Testes primeiro: campos rotulados, erro anunciado, prévia aria-live, estados vazio/loading/erro. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=signature`
- [ ] 2.2 Campos nome/link/rodapé e prévia instantânea por canal; textos em `messages/*.json` (pt primeiro). Verificar com `yarn --cwd packages/frontend type-check`

## 3. Docs (executor: backend)
- [ ] 3.1 Atualizar BR-CONT-008/010, BR-PUB-011 e o catálogo. Verificar com `grep -n "brandLink" docs/business-rules/CONTENT.md`
