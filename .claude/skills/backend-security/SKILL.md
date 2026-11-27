---
name: backend-security
disable-model-invocation: true
description: Auditoria defensiva de segurança do backend SIL com as regras BR-XXX do catálogo. Use ao revisar módulo, diff ou PR que toque auth, ownership, plano/cota, segredos, webhooks, filas, integrações externas, IA ou LGPD. Somente leitura; saída BLOQUEIA/SUGESTÃO/DÚVIDA com arquivo:linha e SECURITY VERDICT.
when_to_use: security-review, module-audit, pr-review, hotfix-validation, pre-merge
version: 1.1
user-invocable: true
model: inherit
allowed-tools: Read, Grep, Glob, Bash
---

# Segurança do backend SIL

Só o que é específico do SIL. Estilo, escopo e throttle no diff: `revisao-regras-backend`. SOLID/DDD e NestJS
genérico: `nestjs-seguranca-solid`. Read-only: nunca corrige, não abre issue, não comenta em PR, não acessa host fora
de `localhost`, não lê `.env*` reais.

## Economia de tokens

- Diff só de frontend, CSS, docs ou teste sem mudança de comportamento: emita `SECURITY VERDICT: PASS` sem varrer.
- `checklist.md` (nesta pasta) tem uma seção por superfície, cada uma com a linha "Onde:" dos arquivos. Abra só as
  seções que o diff toca, com `grep -n '^## ' checklist.md` e `sed -n`, nunca o arquivo inteiro.
- Varredura só no escopo: `bash .claude/skills/backend-security/scripts/varredura-sil.sh <caminho...>`. Para
  ownership, SQL cru, log e segredo, use `bash .claude/skills/nestjs-seguranca-solid/scripts/varredura.sh <caminho>`.
  Mais de 50 hits é ruído: reduza o escopo.
- `graphify explain|query` antes de abrir arquivo; leia só o trecho do hit. Resposta em até ~15 linhas.

## Regras que nunca relaxam

1. Autorização e papel decididos no servidor (BR-USER-001); recurso escopado por `userId`, não existe `tenantId` (BR-USER-002).
2. Plano e cota só pelo `PlanAccessService` (`CLAUDE.md`, BR-PAY-006).
3. Segredo comparado com `timing-safe-equal.ts` (BR-SEC-010); credencial cifrada e nunca devolvida (BR-SEC-009, BR-CHAN-004).
4. Webhook: assinatura, janela de tempo e idempotência gravada só em estado terminal (BR-PAY-004, BR-PAY-005, BR-CHAN-008).
5. Job revalida usuário, plano e recurso; retry não duplica envio (BR-PUB-002, BR-CAMP-020).
6. URL do usuário não alcança rede interna (BR-CHAN-003); chamada externa com `fetchWithTimeout` (BR-SEC-016).
7. Só API oficial, com as exceções do dono (2026-11-18: Omni Z-API, leitura de grupos e scanner de listagem, sempre com opt-in e limites anti-banimento; ver BR-SEC-001). Continuam proibidos: bypass de CAPTCHA ou de limite, envio em massa, conta falsa, fraude de clique, e baixar página de produto de loja (BR-SEC-001, BR-SEC-002).
8. Pular throttle é pular os dois nomes, `default` e `api-key` (BR-AUTH-001).
9. Erro previsível não vira 500 nem leva detalhe interno (BR-SEC-015); log sem segredo nem PII (BR-SEC-006).

## Procedimento

1. Escopo: `git diff <base>...HEAD --stat` (base padrão `develop`) ou o módulo pedido.
2. Varredura no escopo e seções do checklist das superfícies tocadas, incluindo a tabela de anti-padrões.
3. Leia o trecho de cada hit (rota -> guard -> DTO -> service -> Prisma/HTTP) antes de concluir. Hit não é prova.
4. Teste de segurança enfraquecido ou apagado no diff = BLOQUEIA.
5. Cada achado com `BR-XXX` + `arquivo:linha` + evidência. Sem lastro no catálogo, no `CLAUDE.md` ou numa change OpenSpec, não é achado.

## Severidade

- **BLOQUEIA:** vazamento entre usuários, bypass de auth/authz, dinheiro (assinatura, valor, moeda, estorno,
  idempotência), segredo exposto, SSRF, publicação duplicada, teste de segurança enfraquecido.
- **SUGESTÃO:** sem brecha direta (timeout ausente em host fixo, `select` largo sem dado sensível, log verboso sem PII).
- **DÚVIDA:** decisão de produto (ex.: BR-MKT-002); nunca vira BLOQUEIA.
- Gravidade que depende de algo fora do escopo: classifique pelo que leu e ponha o ponto em `não verificado`.

## Saída

```
BLOQUEIA packages/backend/src/modules/x/x.service.ts:42 - findUnique por id sem userId (BR-USER-002) - evidência: `where: { id }` - teste: não
SUGESTÃO packages/backend/src/modules/y/y.provider.ts:88 - fetch sem timeout (BR-SEC-016) - evidência: `fetch(` cru
DÚVIDA   packages/backend/src/modules/marketplace/providers/shopee.provider.ts:48 - comissão para a plataforma é intencional? (BR-MKT-002)

SECURITY VERDICT: PASS | FAIL
escopo: <módulo ou diff>
achados: <x> BLOQUEIA, <y> SUGESTÃO, <z> DÚVIDA
BRs: <ids>
destino: <backend|frontend|devops|spec-writer> por achado
não verificado: <o que ficou fora>
```

`FAIL` com qualquer BLOQUEIA. O bloco sai sempre (o hook `.claude/hooks/handoff.js` valida a linha do veredito).

## Manutenção

BR mudou de status no `docs/business-rules/BUSINESS_RULES_CATALOG.md`: atualize a linha do `checklist.md`. Change
arquivada: troque a coluna "change" por "corrigido" e mantenha o padrão de busca, que vira guarda contra regressão.
Suba `version` e anote no `README.md`.
