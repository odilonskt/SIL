# Tasks

Executor: `backend`. Verificação geral: `cd packages/backend && yarn -s type-check && yarn -s lint:check && yarn -s test`.

- [ ] 1. Specs primeiro: `image-signature.util.spec.ts` (válidos, só-cabeçalho, truncados) e `static-assets.spec.ts`
      (nosniff + CORP via express + helmet antes). Ver falhar: `yarn -s test`.
- [ ] 2. Implementar `static-assets.ts`, reordenar `main.ts`, validação estrutural em `image-signature.util.ts`.
- [ ] 3. `yarn -s type-check && yarn -s lint:check && yarn -s test`.
- [ ] 4. (Aguarda decisão do dono) remover EXIF reprocessando a imagem com dependência nova: fora desta change.
