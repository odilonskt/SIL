## Estado dos PRs (2026-12-14, lido por `gh pr list`/`gh pr view`)

34 PRs abertos. `mergeable`/`mergeStateStatus` abaixo são o que o `gh` devolveu na leitura; envelhecem rápido, reconferir antes de agir. CI = checks em FAILURE lidos só nos PRs com valor; "não lido" = não consultei.

Já na `develop`: #934 (MERGED 2026-12-13 23:38 UTC). Mergeados em branch de pilha, **não** na develop: #1000, #1001, #1002 (base `feat/chatbot-acoes-confirmacao`, 19:52 UTC de 12-13).

| PR | Base | mergeable / estado | CI falho |
|---|---|---|---|
| #944 núcleo do agente | develop | MERGEABLE / CLEAN | não lido |
| #946 conversa/SSE | #944 | MERGEABLE / CLEAN | não lido |
| #975 pesquisa de produto | #946 | MERGEABLE / CLEAN | não lido |
| #977 ações/confirmação | #975 | MERGEABLE / CLEAN | não lido |
| #989 bots da plataforma (#984) | develop | MERGEABLE / BLOCKED | nenhum |
| #935 API de artes | develop | MERGEABLE / CLEAN | nenhum |
| #936 upload | #935 | MERGEABLE / CLEAN | não lido |
| #1007 modelos de arte | #936 | MERGEABLE / CLEAN | não lido |
| #1008 IA de layout | #1007 | MERGEABLE / CLEAN | não lido |
| #1009 fluxo e2e/isolamento | #1008 | MERGEABLE / CLEAN | não lido |
| #1010 exportar PNG em fila | #1009 | MERGEABLE / CLEAN | não lido |
| #1011 renderer napi-rs canva | #1010 | MERGEABLE / CLEAN | nenhum |
| #958 contrato canvas front | develop | MERGEABLE / BLOCKED | nenhum |
| #913 code scanning | develop | MERGEABLE / BLOCKED | nenhum |
| #914 followups | #913 | MERGEABLE / CLEAN | não lido |
| #916 front: cabeçalhos | develop | MERGEABLE / BLOCKED | não lido |
| #917 docs antes/depois | develop | MERGEABLE / BLOCKED | não lido |
| #842 e-mails | develop | MERGEABLE / CLEAN | não lido |
| #843 layout/logo | #842 | MERGEABLE / CLEAN | não lido |
| #840 guia de início | `feat/dashboard-guia-inicio` -> base `feat/compose-ux-fluxo-link` | MERGEABLE / CLEAN | não lido |
| #841 afiliado | `test/whatsapp-disparo` | MERGEABLE / CLEAN | não lido |
| #920 admin métricas | develop | MERGEABLE / BLOCKED | Gemini (padroniza PR) |
| #836 dashboard planos | develop | MERGEABLE / BLOCKED | 5 (imagem Docker, type-check, testes, build, validação) |
| #837 postman QA | develop | MERGEABLE / BLOCKED | 2 (Gemini) |
| #932 Node 24 | develop | MERGEABLE / BLOCKED | Versão do Node, validação de PR |
| #949 /status | develop | MERGEABLE / BLOCKED | Testes, validação de PR |
| #999 menu/suporte | develop | MERGEABLE / UNSTABLE | Evidência visual |
| #965 RDS tags | develop | MERGEABLE / BLOCKED | fluxo de branches, validação de PR |
| #921, #931 | develop | MERGEABLE / BLOCKED | não lido |
| #996 integração canvas | develop | **CONFLICTING / DIRTY** | Testar Backend |
| #997 integração chatbot | develop | MERGEABLE / UNSTABLE | Testar Backend |
| #978 develop -> main | main | MERGEABLE / BLOCKED | 3 (fluxo de branches, evidência, validação) |
| #1004 seguranca-lote6 | main | **CONFLICTING / DIRTY** | nenhum lido |

Conflitos de #913, #914, #920, #935, #958 (e #949, #1000-#1002 antes do merge) foram resolvidos e empurrados em 2026-12-13/14 (informado pelo dono). O estado acima é o do `gh`; BLOCKED costuma ser revisão/ruleset pendente (causa não verificada), então não se afirma CI verde nesses.

## Ordem de integração (cada passo só após o anterior verde)

1. Independentes: #989, #842 -> #843, #921, #931, #917.
2. Pilha chatbot: #944 -> #946 -> #975 -> #977, cada filho retargetado para `develop` depois que a base entra. #1000-#1002 já estão em `feat/chatbot-acoes-confirmacao` e chegam à develop com o #977 (conferir que a branch contém os 3 commits antes do merge).
3. Pilha canvas (#934 já na develop): #935 -> #936 -> #1007 -> #1008 -> #1009 -> #1010 -> #1011, retargetando cada filho para `develop` após o pai. #958 em paralelo. A issue de destino de #1007-#1011 é inferida do título (não verificado no corpo).
4. Segurança: #913 -> #914; #916 independente.
5. Deploy/CI: #965 (corrigir fluxo de branches). #932 só após decisão do dono.
6. Frontend solto: #949 (Testes e validação), #999 (Evidência visual), #920 (Gemini); #836 só após decisão de dividir.
7. #840 e #841 sobem com suas bases (`feat/compose-ux-fluxo-link`, `test/whatsapp-disparo`): confirmar se essas bases já entraram.

## Decisões do dono (listadas, NÃO decididas)

- **Node 24 (#932)**: subir `.nvmrc`, `engines` e workflows de 22 para 24? O CLAUDE.md hoje exige 22.x.
- **Destino do #978** (develop -> main, 3 checks falhos): manter, fechar ou refazer depois das pilhas.
- **#996 e #997** (integração QA que duplica as pilhas; #996 em conflito): fechar ou manter como rede de segurança.
- **#1004** (alvo `main`, conflito): fechar e dividir em PRs por tema para `develop`.
- **#836** (5 falhas, escopo misto): dividir em PRs menores.
- Épicos `v1.1`/`v2` (canvas BR-CANV-*, chatbot BR-CHAT-*): confirmar que ficam fora do lançamento v1.

## Risco

Apagar a base de uma pilha com `--delete-branch` fecha os PRs filhos: retargetar para `develop` antes.
