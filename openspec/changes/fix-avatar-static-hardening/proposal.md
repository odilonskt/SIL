## Why

`main.ts` registra `useStaticAssets` (`/uploads/*`) antes do helmet, então os avatares não recebem
`X-Content-Type-Options: nosniff` nem os demais headers; `detectImageType` só confere os primeiros bytes
(12 no WEBP) e o restante do arquivo é livre; `AvatarStorageService.save` grava os bytes como vieram, com EXIF. Issue #82.

## What Changes

- `config/static-assets.ts` passa a concentrar as opções do estático de uploads, com `setHeaders` que define
  `X-Content-Type-Options: nosniff` (e mantém `Cross-Origin-Resource-Policy: cross-origin`). `main.ts` usa isso e passa a
  registrar o helmet **antes** do estático.
- `detectImageType` passa a validar a estrutura, sem dependência nova: JPEG (segmentos até o SOF/SOS e marcador EOI no
  fim), PNG (IHDR primeiro, cadeia de chunks consistente, IEND no fim) e WEBP (tamanho RIFF igual ao do arquivo e primeiro
  chunk VP8/VP8L/VP8X). Cabeçalho válido com conteúdo inválido vira `null`, e o controller já responde 400.

**Pendente de decisão do dono (não implementado aqui)**: reprocessar a imagem para remover EXIF/GPS e garantir que o
conteúdo é uma imagem decodificável exige dependência nova (por exemplo `sharp`). Pergunta registrada na issue. Esta change
NÃO remove metadados; a validação estrutural reduz mas não elimina conteúdo arbitrário dentro de segmentos válidos.

## Capabilities

### New Capabilities
- `avatar-upload`: avatares servidos com `nosniff` e aceitos só se a estrutura do arquivo é válida.

## Impact

- `packages/backend/src/main.ts`, novo `src/config/static-assets.ts` (+ spec),
  `src/modules/auth/utils/image-signature.util.ts` (+ spec novo).
