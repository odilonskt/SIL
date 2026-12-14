## 1. Matriz issue -> PR (2026-12-14; 40 com PR por título, 119 sem; ver `proposal.md`)

Cobertura por PR = o PR implementa a issue; a issue `[qa]` correspondente continua aberta até a aceitação.

| Épico | Issues | PR | Sem PR |
|---|---|---|---|
| Chatbot back | #909 (#944), #880 (#946), #882/#856 (#975), #886/#858 (#977), #878/#879/#854 (#978, a confirmar) | #944, #946, #975, #977, #978 | #881 #883-#885 #887-#893 #903-#908 #910 #911 #855 #857 #859-#861 |
| Canvas | #862 (implementada, fechar após conferir), #863/#846/#865/#869 (#958), #864/#847 (#935), #866/#848 (#936), #874 (#1007), #870 (#1008), #876 (#1009), #872 (#1010); #1011 renderer; as 4 últimas por título, não verificado | #958, #935, #936, #1007-#1011 | #849-#853 #867 #868 #871 #873 #875 #877 + #1006 (LGPD EXIF) |
| Admin | #813/#831 e #814 e #817 (#920) | #920 | #815 #816 #832-#835 |
| Segurança | #807 #808 #809 #810 #811 #826 #689 | #913 #914 #916 #917 | #825 #827-#829 |
| Validação | #818 (#837, só coleção Postman) | #837 | #791 #794 #819 #956 |
| Deploy AWS | #898 (parcial, #965) | #965 | #694-#699 #795-#797 #894-#897 #899-#902 |
| SEO | nenhuma | nenhum | #700-#703 #798-#801 |
| UX/ícones/logo | #802 (#840, base `feat/compose-ux-fluxo-link`), #998 (#999) | #840 #999 | #803-#806 #820-#824 |
| E-mail | #691 | #842 #843 | #788 |
| Lançamento | #696 | #921 | - |
| QA avulsas | #956 (#993), #926 (#992), #994 (#995) já com PR mergeado, aguardando aceitação | #993 #992 #995 (merged) | #945 #990 #1003 #1012 |
| Produto/QA por épico | #679-#690 #692 #693 #695 #771-#793 | nenhum | todas |
| Canais/admin v1.1 | #984 (#989), #940 | #989 | #940 |

## 2. Integração (ordem em design.md)

- [ ] 2.1 (devops) Conferir #935 e #958 (conflitos já resolvidos) e #996 (conflito aberto). Verificar com `gh pr view 996 --json mergeable` e `gh pr checks 958`.
- [ ] 2.2 (devops) Integrar pilha chatbot #944 -> #946 -> #975 -> #977 (com #1000-#1002 já na base) e pilha canvas #935 -> #936 -> #1007 -> #1011 retargetando cada filho. Verificar com `gh pr view <n> --json baseRefName,mergeable`.
- [ ] 2.3 (devops) Integrar #913 -> #914 e #916 com CodeQL e Evidência visual verdes. Verificar com `gh pr checks 913`.
- [ ] 2.4 (devops) Integrar #989, #842 -> #843, #921, #931, #917, #965. Verificar com `gh pr checks <n>`.
- [ ] 2.5 (frontend) Corrigir Evidência visual de #949, #999, #920. Verificar com `gh pr checks <n>`.

## 3. Lote A, deploy AWS mvp (P0): #694-#699, #795-#797, #894-#902

- [ ] 3.1 (devops) Uma tarefa por etapa 0-7 com critério de saída da issue. Verificar com `gh issue view <n>` (checklist marcado) e `scripts/` de fumaça do deploy.

## 4. Lote B, segurança mvp (P0): #825, #827-#829

- [ ] 4.1 (backend) Testes antes: SSRF/HMAC/e-mail sem regex frágil/CSP que falha fechado. Verificar com `yarn --cwd packages/backend test --testPathPatterns=ssrf|crypto|csp`.
- [ ] 4.2 (backend) Aceitar #807-#811 e fechar após #913/#914/#916 entrarem. Verificar com `gh api repos/:owner/:repo/code-scanning/alerts?state=open`.

## 5. Lote C, produto mvp: #679-#682, #688-#692, #771-#773, #775-#779, #781, #785-#789

- [ ] 5.1 (backend) Cada `[qa]` com seu cenário (BR-LINK-*, BR-PAY-*, BR-PUB-*) rodado no teste mais próximo. Verificar com `yarn --cwd packages/backend test --testPathPatterns=<módulo>`.
- [ ] 5.2 (frontend) Estados vazio/carregando/erro e a11y das telas ligadas. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=<tela>`.

## 6. Lote D, validação e QA avulsa: #791, #794, #819, #956, #945, #990, #994, #926, #1003

- [ ] 6.1 (backend) #956: 400 de UUID em pt-BR no formato VALIDATION_ERROR (escrever o teste primeiro). Verificar com `yarn --cwd packages/backend test --testPathPatterns=parse-uuid`.
- [ ] 6.2 (backend) #945: e2e do chatbot sem Redis deve ficar skipped, nunca passed. Verificar com `yarn --cwd packages/backend test --testPathPatterns=chatbot` e conferir a contagem `skipped`.
- [ ] 6.3 (frontend) #990: parar de chamar `/chatbot/state` (404) e ler o evento do SSE. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=chat`.
- [ ] 6.4 (frontend) #994: `__name is not defined` no build de produção. Verificar com `yarn --cwd packages/frontend build` e abrir a página sem erro no console.
- [ ] 6.5 (backend) #926: mensagem da chave Shopee estável e sem termo técnico. Verificar com `yarn --cwd packages/backend test --testPathPatterns=shopee`.
- [ ] 6.6 (frontend) #791/#794/#819: erro por campo nos formulários. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=form`.
- [ ] 6.7 (backend) #1003: triar a lista do QA em issues próprias; nada pós-Demo Day entra antes do lote C. Verificar com `gh issue view 1003`.

## 7. Lote E, SEO v1: #700, #798 (mvp); #701-#703, #799-#801 depois

- [ ] 7.1 (frontend) Metadados, sitemap, robots e JSON-LD (skill `seo`). Verificar com `yarn --cwd packages/frontend build` e `curl -s localhost:3000/sitemap.xml`.

## 8. Lote F, UX/ícones/logo/admin (v1.1): #803-#806, #820-#824, #815, #816, #832-#835, #940

- [ ] 8.1 (frontend) Um PR por issue, com `ui-auditor` antes. Verificar com `yarn --cwd packages/frontend test --testPathPatterns=<área>`.

## 9. Lote G, canvas e chatbot restantes (v1.1/v2, por último)

- [ ] 9.1 (backend/frontend) Canvas #849-#853, #867, #868, #870-#877 respeitando BR-CANV-004, 010, 011 e 013. Verificar com `yarn --cwd packages/backend test --testPathPatterns=canvas`.
- [ ] 9.2 (backend/frontend) Chatbot #881, #883-#893, #903-#911 respeitando BR-CHAT-*; flag de lançamento (#911) por último. Verificar com `yarn --cwd packages/backend test --testPathPatterns=chatbot`.

## 10. Decisões do dono (não executar sem resposta)

- [ ] 10.1 Registrar nos PRs a resposta do dono sobre #932, #978, #996, #997, #1004, #836. Verificar com `gh pr view <n> --comments`.
