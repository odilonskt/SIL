## 1. #862 Contrato do documento (backend)

- [x] 1.1 Testes `canvas-document.validator.spec.ts` e `canvas-contrato-doc.spec.ts` (formato/dimensão, 30 camadas, 256 KB, url/base64, aiGenerated, propriedade extra, entrada hostil). Verificar com `yarn --cwd packages/backend test --testPathPatterns=canvas`
- [x] 1.2 Constantes (`CANVAS_MAX_LAYERS`, `CANVAS_MAX_DOCUMENT_BYTES`, formatos), DTOs em `src/modules/canvas`, fixtures, `docs/CANVAS_CONTRATO.md`; sem Prisma. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`

## 2. #868 Mock da API (backend)

- [ ] 2.1 Teste que valida cada fixture contra os DTOs e confere que não há controller de mock. Verificar com `yarn --cwd packages/backend test --testPathPatterns=canvas-fixtures`
- [ ] 2.2 Fixtures de sucesso e 400/403/404/409/413/429 por rota; tabela de rotas em `docs/CANVAS_CONTRATO.md`. Verificar com `yarn --cwd packages/backend test --testPathPatterns=canvas`

## 3. #864 API de artes (backend)

- [ ] 3.1 Testes de serviço: where `{id,userId}`, 404, filtro, limite, corrida em transação. Verificar com `yarn --cwd packages/backend test --testPathPatterns=canvas-designs`
- [ ] 3.2 `CanvasDesign` e `Plan.maxCanvasDesigns` (migration nova, sem editar antigas), `PlanAccessService`, rotas com `ParseUUIDPipe`, limite do body parser >= `CANVAS_MAX_DOCUMENT_BYTES` nas rotas do canvas. Verificar com `yarn --cwd packages/backend prisma:generate && yarn --cwd packages/backend test --testPathPatterns=canvas-designs`
- [ ] 3.3 Atualizar `docs/business-rules/CANVAS.md` e o catálogo. Verificar com `grep -c "BR-CANV" docs/business-rules/BUSINESS_RULES_CATALOG.md`

## 4. #866 Upload (backend)

- [ ] 4.1 Testes: tipo pelos bytes, SVG, 10 MB, 4096x4096, `rightsConfirmed`, URL expirada/adulterada, uploadId alheio. Verificar com `yarn --cwd packages/backend test --testPathPatterns=canvas-uploads`
- [ ] 4.2 `CanvasUpload` (migration nova), `CanvasStorage`, env no Zod, URL assinada HMAC 10 min. Verificar com `yarn --cwd packages/backend type-check`

## 5. #870 IA (backend, com `ia` e `canais` se preciso)

- [ ] 5.1 Testes: cota, variations, saída inválida com 1 retry, image/logo recusados, aiGenerated forçado, injeção. Verificar com `yarn --cwd packages/backend test --testPathPatterns=canvas-ai`
- [ ] 5.2 `POST /canvas/ai/suggest` estendendo `content/ai-content.service.ts`. Verificar com `yarn --cwd packages/backend test --testPathPatterns="canvas-ai|ai-content"`

## 6. #872 Exportar PNG (backend, com `filas` e `dependencias`)

- [ ] 6.1 `dependencias` decide a lib de render. Verificar com `yarn --cwd packages/backend type-check`
- [ ] 6.2 Testes: jobId determinístico, 3 tentativas, 8 MB, dimensões, sem rede. Verificar com `yarn --cwd packages/backend test --testPathPatterns=canvas-export`
- [ ] 6.3 `CanvasExport` (migration nova), fila, processor, fontes OFL locais. Verificar com `yarn --cwd packages/backend test --testPathPatterns=canvas-export`

## 7. #874 Modelos (backend)

- [ ] 7.1 Testes de `resolveTemplateVariables` e das rotas. Verificar com `yarn --cwd packages/backend test --testPathPatterns=canvas-templates`
- [ ] 7.2 `save-as-template`, `GET /canvas/templates?format`, `POST /canvas/templates/:id/use`. Verificar com `yarn --cwd packages/backend test --testPathPatterns=canvas-templates`

## 8. #876 Testes e2e e manual (backend)

- [ ] 8.1 `test/canvas.e2e-spec.ts`: fluxo de A, isolamento de B contra A = 404, segurança. Verificar com `yarn ci:agent e2e`
- [ ] 8.2 `docs/CANVAS_TESTE_MANUAL.md`. Verificar com `ls docs/CANVAS_TESTE_MANUAL.md`
