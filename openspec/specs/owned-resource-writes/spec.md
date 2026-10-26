# owned-resource-writes Specification

## Purpose

Garante que toda operação de escrita (atualização ou remoção) sobre um recurso pertencente a um usuário só afeta aquele recurso quando ele realmente pertence ao usuário autenticado, de forma atômica e sem depender de disciplina manual repetida em cada service.

## Requirements

### Requirement: Escrita em recurso de um dono é escopada e atômica
Toda atualização ou remoção de um recurso pertencente a um usuário (afiliado, conexão social, template de conteúdo, post de venda, campanha) SHALL ser executada em uma única operação que inclui o identificador do recurso e o identificador do dono na mesma condição de busca, e SHALL verificar que exatamente um registro foi afetado antes de considerar a operação bem-sucedida.

#### Scenario: Dono atualiza seu próprio recurso
- **WHEN** um usuário autenticado solicita atualização de um recurso que lhe pertence
- **THEN** o recurso é atualizado e a operação retorna sucesso

#### Scenario: Usuário tenta alterar recurso de outro dono
- **WHEN** um usuário autenticado solicita atualização ou remoção de um recurso que pertence a outro usuário
- **THEN** o sistema responde como se o recurso não existisse (404), sem revelar que ele existe sob outro dono, e nenhum dado é alterado

#### Scenario: Recurso não existe
- **WHEN** um usuário autenticado solicita atualização ou remoção de um identificador que não corresponde a nenhum recurso
- **THEN** o sistema responde 404 e nenhum dado é alterado

### Requirement: Checagem de posse não cria janela de corrida
A verificação de posse de um recurso SHALL ocorrer na mesma operação de escrita (não em uma leitura separada seguida de uma escrita por id), de modo que uma mudança de dono entre a checagem e a escrita não possa resultar em alteração de um recurso que não pertence mais ao solicitante.

#### Scenario: Concorrência entre checagem e escrita
- **WHEN** duas requisições concorrentes tentam escrever no mesmo recurso, uma delas por um usuário que deixou de ser o dono entre a leitura e a escrita
- **THEN** apenas a requisição do dono legítimo no momento da escrita tem efeito

### Requirement: Rotas administrativas são explicitamente sem escopo de dono
Uma rota de visão administrativa (listagem cross-usuário para auditoria/operação) SHALL ser identificável como tal e SHALL exigir papel de administrador, distinta de uma rota de recurso de dono que aplica a Requirement acima.

#### Scenario: Admin lista recursos de todos os usuários
- **WHEN** um usuário com papel de administrador acessa uma rota de visão administrativa
- **THEN** o sistema retorna recursos de múltiplos usuários, e a mesma rota é inacessível a um usuário sem papel de administrador
