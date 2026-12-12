---
name: teste-leve
description: Rodar jest, tsc, eslint e builds no SIL sem travar o PC (15,8 GB de RAM, já houve desligamentos). Use antes de qualquer yarn test, nx run-many, jest, build ou tsc, e ao delegar execuções a subagentes.
---

Esta máquina já desligou 3 vezes rodando jest com workers demais. Um worker do jest do backend ≈ 1,2 GB.

## Regras
1. **Um passo pesado por vez.** Nada de `yarn test` na raiz (o Nx sobe backend e frontend juntos), nem suítes em
   vários subagentes ao mesmo tempo, nem outra sessão rodando jest enquanto esta roda.
2. **Workers:** `--maxWorkers=2` sempre (o backend já tem 2 no `package.json`; passe a flag mesmo assim).
   `node --max-old-space-size=2048` se o processo crescer.
3. **RAM livre antes de começar** (PowerShell): `(Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory` em KB.
   - ≥ 3 GB (3145728): ok com `--maxWorkers=2`.
   - 1 a 3 GB: `--runInBand` e peça ao usuário para descarregar abas do Firefox.
   - < 1 GB: não rode; avise.
4. **Node pelo Windows (PowerShell), não pelo WSL**, Node 24 (`nvm use`). O WSL está limitado a 4 GB.
5. Leve: `tsc --noEmit` e ESLint type-aware (~0,75 GB cada). `yarn dev` e Docker não foram medidos: um por vez.

## Flag certa por pacote (flag errada = resultado errado)
- Backend (Jest 29): `yarn --cwd packages/backend test --testPathPattern=<regex>`. A flag do frontend é ignorada e
  roda a suíte inteira.
- Frontend (Jest 30): `--testPathPatterns=<regex>`. A do backend dá erro.
- `-t "<titulo>"` que não casa nada sai com exit 0 e tudo pulado: confira o número de testes que passaram.
- `yarn lint` do backend reescreve arquivos (`--fix`): para só checar, `lint:check`.

## Erros que enganam
- Erro de **sintaxe** (TS1002 etc.) dentro de `node_modules`: arquivo truncado no cache do Yarn, não bug do repo.
  Compare com o `.yarn-tarball.tgz` do cache e re-extraia:
  `tar -xzf <cache>/node_modules/<pkg>/.yarn-tarball.tgz -C node_modules/<pkg> --strip-components=1` (e igual no cache).
- `engine "node" is incompatible`: Node não é 24.x. `yarn --cwd packages/<x>` não checa; localmente use
  `yarn install --frozen-lockfile --ignore-engines`.
- Tipos do Prisma velhos: `yarn --cwd packages/backend prisma:generate`.
