## ADDED Requirements

### Requirement: Retry pendente mantém o post agendado
Enquanto um disparo ainda tiver tentativas de retry e ao menos um alvo com falha transitória, o post SHALL permanecer `SCHEDULED` e esse alvo SHALL permanecer `SCHEDULED`; o post SHALL passar a `FAILED` só quando todas as falhas forem permanentes ou as tentativas se esgotarem, e a `SENT` só quando todos os alvos estiverem `SENT`. Um alvo já `SENT` SHALL NOT ser reenviado.

#### Scenario: Falha transitória com tentativas restantes
- **WHEN** um disparo tem um alvo `SENT` e outro com `503`, e ainda restam tentativas
- **THEN** o post continua `SCHEDULED`, o alvo `SENT` não muda e o outro continua `SCHEDULED`

#### Scenario: Falha permanente fecha o post
- **WHEN** um disparo termina sem alvo pendente, com ao menos um alvo `FAILED` permanente
- **THEN** o post passa a `FAILED`, sem novo disparo automático
