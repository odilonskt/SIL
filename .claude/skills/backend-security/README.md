# backend-security

Skill de auditoria defensiva do backend SIL. Entrada: `SKILL.md` (lido sob demanda pelo agente `security`). Checklist por
superfície e anti-padrões: `checklist.md` (Markdown puro, lido por seção). Varredura das regras do SIL:
`scripts/varredura-sil.sh [escopo...]`; ownership, SQL cru, log e segredo ficam na varredura de
`nestjs-seguranca-solid/scripts/varredura.sh` (não duplicada aqui).

## Smoke test

**2026-11-09**, `origin/develop` em `dcd51d5`, rodado por um agente sem contexto prévio que só leu `SKILL.md`.

| Caso | Escopo | Resultado | Falso positivo |
|---|---|---|---|
| P0 real | `modules/automation/publishers` + `modules/payments/providers` | `FAIL`: BLOQUEIA BR-CHAN-003 em `discord.publisher.ts:58` e `postiz.publisher.ts:60` (URL da credencial só passa por `isHttpUrl`); SUGESTÃO BR-CHAN-003 em `weibo.publisher.ts:52` (origem da `imageUrl` não verificada); SUGESTÃO BR-SEC-016 em `mercadopago.provider.ts:195` (`fetch` cru) | Nenhum. Os três pontos de SSRF são os que o catálogo cita; a correção está no PR #444 (`fix/block-ssrf-egress`), ainda fora do `develop` |
| Diff limpo | `git diff 0e026ce^ 0e026ce` (prettier em teste do frontend) | `PASS`, 0 achados | Nenhum |

Ajustes feitos depois do teste: o script aceita vários escopos; o veredito sai sempre, mesmo sem varredura; a
severidade de timeout ausente (SUGESTÃO) e de SSRF (BLOQUEIA) ficou explícita; achado cuja gravidade depende de algo
fora do escopo vai com o ponto aberto em `não verificado`. Na v1.1 o `SKILL.md` caiu de 10,5 KB para 4,7 KB: o mapa de
arquivos virou a linha "Onde:" de cada seção do `checklist.md`, e a skill deixou de ser pré-carregada no agente.

## Fora de propósito

- `skills-lock.json`: só trava skills de terceiros (`docs/WORKFLOW.md`, change `lock-agent-supply-chain`). A versão
  desta skill fica no frontmatter.
- `/metrics` protegido, DLQ com `AuditLog` e `INTEGRACAO_NAO_OFICIAL`: sem lastro no catálogo, no `CLAUDE.md` nem em
  change OpenSpec.
- Pasta `patterns/`: não agregava além do checklist.
