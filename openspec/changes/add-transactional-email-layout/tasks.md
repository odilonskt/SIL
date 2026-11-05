## 1. Backend (executor: backend)

- [x] 1.1 Testes primeiro em `mail.service.spec.ts`: para os 9 métodos, assunto inalterado, `<table`, `SIL`, ausência de `<svg`/`<style`, frase original do corpo presente, URL como texto além do href, escape XSS, caso sem SMTP só loga. Verificar com `yarn --cwd packages/backend test mail` (deve falhar antes do código)
- [x] 1.2 Criar o helper de layout em `mail.service.ts` (tabela responsiva, estilos inline, wordmark SIL em faixa neon com texto escuro, rodapé simples) e envolver o corpo dos 9 e-mails sem alterar texto nem assunto. Verificar com `yarn --cwd packages/backend test mail`

## 2. Qualidade (executor: backend)

- [x] 2.1 Tipos. Verificar com `yarn --cwd packages/backend type-check`
- [x] 2.2 Lint somente checagem (nunca `yarn lint`, que roda `--fix`). Verificar com `yarn --cwd packages/backend lint:check`
