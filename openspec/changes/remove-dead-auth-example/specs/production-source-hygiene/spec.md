# Spec Delta

## Purpose

Mantém `packages/backend/src` livre de código que não faz parte do produto, para que nada que seja só exemplo ou roteiro seja compilado, empacotado ou copiado por engano.

## ADDED Requirements

### Requirement: Nenhum código de exemplo em src
O diretório `packages/backend/src` SHALL NOT conter arquivos de exemplo, demonstração ou roteiro de uso (nomes `*.example.ts`, `*.sample.ts` ou diretórios `examples/`). Material desse tipo SHALL viver em `docs/`.

#### Scenario: Busca por arquivos de exemplo
- **WHEN** se procura em `packages/backend/src` por arquivos `*.example.*`, `*.sample.*` ou por diretórios chamados `examples`
- **THEN** a busca não encontra nada

#### Scenario: Arquivo removido não deixa referência pendente
- **WHEN** se procura em `packages/backend/src` e em `docs/` pelo texto `ip-validation-usage`
- **THEN** a busca não encontra nenhuma ocorrência

### Requirement: O conteúdo útil do exemplo removido continua documentado
O roteiro de integração de validação por IP (login, pagamento, gestão de IPs pelo usuário e notificações) SHALL continuar disponível em `docs/IP_SECURITY_IMPLEMENTATION.md`, identificado como esboço de design ainda não implementado, e SHALL NOT incluir geração de código de verificação com `Math.random()`.

#### Scenario: A doc preserva as seções do roteiro
- **WHEN** se abre `docs/IP_SECURITY_IMPLEMENTATION.md`
- **THEN** existe uma seção com os roteiros de login, pagamento, endpoints de IP e notificações, marcada como não implementada, e a doc não contém `Math.random`

### Requirement: Remover o exemplo não altera o build nem os testes
A remoção SHALL manter o type-check, o build e a suíte de testes do backend passando, sem alterar nenhuma rota, service ou schema.

#### Scenario: Verificações do backend após a remoção
- **WHEN** se executam o type-check, o build e os testes unitários do backend
- **THEN** todos terminam com sucesso e o número de testes é o mesmo de antes da remoção
