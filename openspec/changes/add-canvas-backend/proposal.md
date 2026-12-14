## Why

O épico #680 (canvas de criação de arte com IA) precisa de um back-end que guarde artes em camadas, receba imagens do
usuário, sugira texto por IA e exporte PNG, sem abrir brechas: SSRF por URL de imagem, XSS por SVG, saída de IA sem
validação, vazamento entre usuários e custo de IA fora da cota. O contrato do documento vem primeiro para o front-end
trabalhar em paralelo contra fixtures. Regras: `docs/business-rules/CANVAS.md` (BR-CANV-001 a 013).

## What Changes

Oito issues, nesta ordem (cada uma vira um PR):

1. #862 contrato do documento: DTOs, constantes, fixtures, `docs/CANVAS_CONTRATO.md`, módulo `src/modules/canvas`. Sem Prisma.
2. #868 mock da API: fixtures JSON de resposta por rota (sucesso, 400/403/404/409/413/429) validadas contra os DTOs; tabela de rotas no contrato.
3. #864 API de artes: `CanvasDesign` (migration nova), `/canvas/designs`, limite por plano.
4. #866 upload: `CanvasUpload`, armazenamento privado, URL assinada.
5. #870 IA: `POST /canvas/ai/suggest`.
6. #872 exportar PNG em fila BullMQ (`CanvasExport`).
7. #874 modelos: salvar como modelo, listar, usar.
8. #876 testes e2e e `docs/CANVAS_TESTE_MANUAL.md`.

Fora de escopo: telas do canvas (front-end), imagem gerada por IA, SVG, edição colaborativa, limite de exportação por
plano, definição do valor de `maxCanvasDesigns` por plano (decisão do dono, Odilon), publicação direta do PNG nos
canais.

## Capabilities

### New Capabilities
- `canvas-document`: contrato do documento e mock da API (#862, #868).
- `canvas-designs`: artes do usuário e limite por plano (#864).
- `canvas-uploads`: upload privado de imagem (#866).
- `canvas-ai`: sugestão de camadas por IA (#870).
- `canvas-export`: exportação PNG em fila (#872).
- `canvas-templates`: modelos e variáveis (#874).

### Modified Capabilities
Nenhuma (a #876 só adiciona testes e doc).

## Impact

- Código: `packages/backend/src/modules/canvas/**`, `app.module.ts`, `shared/plan-access/plan-access.service.ts`
  (#864), `modules/content/ai-content.service.ts` (#870, estender), `test/canvas.e2e-spec.ts` (#876).
- Prisma: `CanvasDesign` e coluna `Plan.maxCanvasDesigns` nullable (#864), `CanvasUpload` (#866), `CanvasExport`
  (#872); sempre migration nova, nunca editar existente. Nada de Prisma na #862 e #868.
- Env (Zod em `config/env.schema.ts`): diretório privado de upload e segredo HMAC da URL assinada (#866), limites da
  fila de exportação (#872).
- Dependência nova: lib de render de PNG, decidida pelo agente `dependencias` antes da #872.
- Docs: `docs/CANVAS_CONTRATO.md`, `docs/CANVAS_TESTE_MANUAL.md`, `docs/business-rules/CANVAS.md` e índices.
- Risco: o body parser JSON do Express tem padrão de 100 KB; as rotas com documento precisam de limite
  >= `CANVAS_MAX_DOCUMENT_BYTES` (#864).
