## ADDED Requirements

### Requirement: NODE_ENV é obrigatório
`validateEnv` SHALL rejeitar a configuração quando `NODE_ENV` estiver ausente ou fora de `development|production|test`,
citando o nome `NODE_ENV` na mensagem.

#### Scenario: Ausente
- **WHEN** `validateEnv` recebe as demais variáveis obrigatórias sem `NODE_ENV`
- **THEN** lança erro que cita `NODE_ENV`

#### Scenario: Valor válido
- **WHEN** `NODE_ENV` é `development`, `production` ou `test`
- **THEN** a validação passa e devolve o valor

### Requirement: Código de produção não lê process.env fora de config/
#### Scenario: Cookie seguro vem do ConfigService
- **WHEN** o login emite o cookie com `NODE_ENV=production` no `ConfigService`
- **THEN** o cookie tem `secure: true`; com `development`, `secure: false`

#### Scenario: Varredura
- **WHEN** se executa `grep -rn "process\.env" packages/backend/src --include=*.ts | grep -v "\.spec\.ts"`
- **THEN** não há resultado
