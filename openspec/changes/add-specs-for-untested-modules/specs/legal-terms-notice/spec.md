# Spec Delta

## Purpose

Define a versão pública dos termos de uso e o aviso de atualização, que só um administrador pode disparar.

## ADDED Requirements

### Requirement: A versão dos termos é pública e estável
`GET /legal/terms` SHALL ser público e SHALL devolver apenas `version` e `updatedAt`, criando o registro na primeira leitura se ele não existir, sem alterar a versão em leituras seguintes.

#### Scenario: Leitura pública
- **WHEN** se inspeciona o controller
- **THEN** `GET /legal/terms` está marcada como `@Public()` e a resposta traz só `version` e `updatedAt`

#### Scenario: Leitura repetida
- **WHEN** `getTermsVersion` é chamado duas vezes seguidas
- **THEN** a versão devolvida é a mesma e o `upsert` não incrementa nada

### Requirement: Só administrador dispara o aviso, que é auditado
`POST /legal/terms/notify` SHALL exigir papel `ADMIN`, incrementar a versão dos termos, gravar auditoria `TERMS_UPDATED_NOTIFIED` com o admin como autor e enviar o e-mail com o link `<FRONTEND_URL>/terms` a todos os usuários, em lotes.

#### Scenario: Papel exigido
- **WHEN** se inspeciona `POST /legal/terms/notify`
- **THEN** exige `ADMIN` por `RolesGuard`

#### Scenario: Versão e auditoria
- **WHEN** `notifyTermsUpdated` é chamado pelo admin
- **THEN** a versão é incrementada em 1, a auditoria é gravada e a resposta traz a nova versão

#### Scenario: Envio em lotes
- **WHEN** existem mais usuários que o tamanho do lote (200)
- **THEN** os usuários são lidos por cursor em ordem de `id`, cada lote é enviado antes do próximo e todos recebem exatamente um e-mail
