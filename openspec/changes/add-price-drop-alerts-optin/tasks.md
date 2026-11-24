# Tasks

Executor: `backend`, depois `frontend`. Depende de decisão do dono (cota e custo) e de canal WhatsApp ativo para o caminho
do WhatsApp.

## 1. Modelo e consentimento
- [ ] 1.1 Testes (falhando): inscrição guarda consentimento; sem inscrição nada é enviado.
- [ ] 1.2 Migração nova (expand-only) com a tabela de inscrições, escopada por `userId` do afiliado.

## 2. Job
- [ ] 2.1 Job BullMQ idempotente comparando preço atual com o de referência, falha aberta.
- [ ] 2.2 Envio por Telegram/Discord em chat individual.
- [ ] 2.3 Envio por WhatsApp Oficial só com template aprovado (criar e submeter com `templates_*`).

## 3. Saída e gestão
- [ ] 3.1 Descadastro imediato (PARAR/botão) e tela de inscritos.
- [ ] 3.2 Regras BR novas e LGPD em `SECURITY_AND_COMPLIANCE.md`.
