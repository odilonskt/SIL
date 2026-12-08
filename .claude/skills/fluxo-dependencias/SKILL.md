---
name: fluxo-dependencias
disable-model-invocation: true
description: Fluxo de dependências e documentação das tecnologias. Chama o agent dependencias (lê a doc oficial, atualiza o "A fazer", remove o que não usa, barra lib suspeita), security, verifier e pr-writer. Use com /fluxo-dependencias [pacote ou "tudo"], ao adicionar ou atualizar lib, ou antes de release.
---

Roteador = sessão principal; regras de cap e veredito em `agent-flow`.

1. `dependencias` com o escopo (um pacote, uma área ou "tudo") e a lista de libs novas ou alteradas
   (`git diff <base>... -- package.json packages/*/package.json`). Ele lê a doc oficial (skill `pesquisa-web`),
   atualiza `docs/DEPENDENCIAS.md`, propõe remoções com prova e devolve `DEPS VERDICT`.
2. `BLOCKED`: pare e mostre ao usuário os bloqueios. Não contorne com allowlist sem a fonte e o motivo escritos.
3. `CHANGES`: aplique as remoções que ele listou (só `package.json`); peça ao usuário `yarn install` para regenerar o lock
   (o guard bloqueia `yarn.lock`). Depois `verifier` (type-check, testes, build; um passo pesado por vez).
4. Major: decisão do usuário, em branch própria (`docs/DEPENDENCIAS.md`, seção Major).
5. `security` se a lib toca auth, cripto, pagamento ou rede. `pr-writer`: `Refs #N`, Verificado / Não verificado.

O CI repete a barreira (`deps-guard.yml`). Nada de commit, push ou deploy.
