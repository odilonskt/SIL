# Proposal

## Why

`packages/backend/src/modules/auth/examples/ip-validation-usage.example.ts` (302 linhas) não é importado por nenhum arquivo (`grep -rn ip-validation-usage packages/backend/src` só devolve o próprio arquivo) e mesmo assim é compilado e empacotado com o código de produção (existe uma cópia em `dist/`). Quem lê `src/` encontra duas funções exportadas que parecem utilitárias (`parseUserAgent`, `generateOtp`) e blocos de comentário que citam classes que **não existem** no repositório (`IpSecurityService`, `IpValidationGuard`, `checkLoginAllowed`): o roteiro de uma funcionalidade ainda não implementada (a Fase 2 de `docs/IP_SECURITY_IMPLEMENTATION.md` está marcada como "Próxima").

Além disso, `generateOtp` usa `Math.random()`, que não é um gerador criptograficamente seguro. Deixado em `src/`, é a primeira coisa que alguém copiaria para gerar um código de verificação.

## What Changes

- O arquivo sai de `src/` e o diretório `auth/examples/` deixa de existir.
- O conteúdo útil (os roteiros de integração em login, pagamento, endpoints de gestão de IPs e notificações) vai para `docs/IP_SECURITY_IMPLEMENTATION.md`, numa seção marcada como esboço de design **ainda não implementado**, para não sugerir que as classes existem.
- `generateOtp` e `parseUserAgent` **não** são copiados como código: `generateOtp` com `Math.random()` é descartado (a doc cita `crypto.randomInt` como o caminho correto) e `parseUserAgent` vira uma frase na doc, já que nada o usa.
- As quatro referências ao arquivo em `docs/IP_SECURITY_IMPLEMENTATION.md` (linhas 103, 140, 186 e 314) passam a apontar para a nova seção, sem link quebrado.
- Fora de escopo: implementar a validação por IP, mexer no schema (`LoginAttempt`, `UserIpSession` ficam como estão), e mudar qualquer rota ou service de `auth`.

## Capabilities

### New Capabilities
- `production-source-hygiene`: o que pode e o que não pode existir em `packages/backend/src` (hoje: nenhum código de exemplo).

### Modified Capabilities
(nenhuma)

## Impact

- **Backend**: remoção de `packages/backend/src/modules/auth/examples/ip-validation-usage.example.ts`. Nenhum import a ajustar.
- **Docs**: `docs/IP_SECURITY_IMPLEMENTATION.md` (nova seção e 4 referências corrigidas). Nota: `docs/` fica fora de `src/`, mas é tocado por esta change.
- **Build**: `nest build` usa `deleteOutDir: true`, então `dist/` perde a cópia compilada no próximo build; `dist/` não é versionado.
- **Banco / env**: nenhum.
