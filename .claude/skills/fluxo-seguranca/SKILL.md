---
name: fluxo-seguranca
disable-model-invocation: true
description: Fluxo de segurança, privacidade e pagamentos (hardening, OWASP, LGPD, Stripe, pentest). Chama security, seguranca/privacidade/stripe, pentest, qa e a releitura independente. Use com /fluxo-seguranca <tarefa, módulo ou "auditar release">.
---

Roteador = sessão principal; regras de cap e veredito em `agent-flow`. Quem corrige nunca audita o próprio trabalho.

**Docs.** Antes de implementar, o agente da etapa lê a doc oficial na versão do projeto: skills owasp-docs, lgpd-docs, stripe-docs, criptografia-docs (ou `pesquisa-web` se não cobrirem). Lib nova ou atualizada: `dependencias` antes de instalar (veredito `BLOCKED` para tudo).

1. **Achar:** `security` (estático, leitura) no módulo ou diff. Antes de release ou após mudar auth, pagamento ou chave: também `pentest` (só localhost ou staging).
2. **Corrigir**, um por tema: `seguranca` (headers, CSP, cookie, XSS, SSRF, validação, ownership), `privacidade` (direitos do titular, exportação, exclusão, consentimento), `stripe` (modo teste apenas).
3. **Reler:** `security` de novo, em contexto novo, só com o diff e os achados. `SECURITY PASS` fecha.
4. **Provar:** `qa` com um teste que falha sem a correção (ownership, rate limit, assinatura de webhook).
5. `pr-writer`; achados em aberto vão no corpo, em "Não verificado".

Decisão jurídica fica com o dono e um advogado. Segredo real e `.env` nunca entram. Cap: 2 rodadas. Nada de commit, push ou deploy.
