# Classificação de Dados

> Todo campo com dado sensível DEVE estar aqui, no mesmo PR em que foi criado.
> Classes e proteções: Segredo de autenticação → hash · Segredo de terceiros → cifra ·
> Pessoal sensível/financeiro → cifra + blind index + máscara · Pessoal → cifra + blind index · Interno → ACL.

| Tabela.campo | Classe | Proteção | Blind index | Máscara na resposta | Base legal (LGPD) | Retenção | Quem pode ver completo |
|---|---|---|---|---|---|---|---|
| `User.passwordHash` | Segredo de autenticação | argon2id | — | nunca retorna | Execução de contrato | vida da conta | ninguém |
| `User.emailEncrypted` | Pessoal | AES-256-GCM, AAD `user:{id}:email` | `emailHash` | `j***@dominio.com` | Execução de contrato | vida da conta + 5 anos | próprio usuário; suporte com audit |
| `User.cpfEncrypted` | Pessoal sensível | AES-256-GCM, AAD `user:{id}:cpf` | `cpfHash` | `***.***.***-12` | Obrigação legal (fiscal) | 5 anos | faturamento (método `getCpfForInvoice`) |
| `SocialConnection.accessTokenEncrypted` | Segredo de terceiros | AES-256-GCM | — | nunca retorna | Execução de contrato | até revogação | publisher, no momento da chamada |

## Chaves
| Nome | Uso | Onde fica | Rotação | Runbook |
|---|---|---|---|---|
| `ENCRYPTION_KEYS` / `ENCRYPTION_ACTIVE_KEY` | cifra de campos | Secret manager | anual ou incidente | `runbooks/rotacao-de-chaves.md` |
| `BLIND_INDEX_KEY` | blind index | Secret manager | só em incidente (exige migração) | idem |
