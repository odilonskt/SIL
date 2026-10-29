## ADDED Requirements

### Requirement: Trocar o papel de um usuário exige confirmação acessível
Em `UsersList`, escolher outro papel no seletor de um usuário SHALL abrir um diálogo de confirmação (`ConfirmDialog`,
construído com `ui/dialog`) e SHALL NOT chamar `PATCH /users/:id` antes de a pessoa confirmar. O diálogo SHALL ser
acessível (título e descrição ligados, foco inicial em "Cancelar", Escape fecha, foco devolvido) e o seletor SHALL
exibir o papel atual até a API confirmar a mudança.

#### Scenario: Escolher um papel abre o diálogo
- **WHEN** o admin escolhe `ANALYST` para o usuário "Ana" (hoje `USER`)
- **THEN** abre um diálogo com o nome "Ana" e o papel novo, e `api.patch` não foi chamado

#### Scenario: Cancelar não muda nada
- **WHEN** o diálogo está aberto e a pessoa aciona "Cancelar" (ou pressiona Escape)
- **THEN** o diálogo fecha, `api.patch` não é chamado e o seletor continua com o papel anterior

#### Scenario: Confirmar chama a API uma vez
- **WHEN** a pessoa aciona "Confirmar" no diálogo de `ANALYST`
- **THEN** `api.patch("/users/<id>", { role: "ANALYST" })` é chamado exatamente uma vez, o botão de confirmar fica
  desabilitado enquanto a chamada está pendente e o diálogo fecha ao terminar

#### Scenario: Promoção a ADMIN com aviso reforçado
- **WHEN** o admin escolhe `ADMIN` para um usuário
- **THEN** a descrição do diálogo informa que o usuário passará a ter acesso total à administração

#### Scenario: Foco com teclado
- **WHEN** o diálogo abre por teclado e em seguida é fechado
- **THEN** o foco inicial estava em "Cancelar", Tab não sai do diálogo enquanto ele está aberto e, ao fechar, o foco volta
  a um elemento da linha do usuário (o seletor)

### Requirement: Desativar uma conta exige confirmação; ativar não
O botão "Desativar" de `UsersList` SHALL abrir o diálogo de confirmação antes de chamar `PATCH /users/:id` com
`{ isActive: false }`. O botão "Ativar" SHALL continuar agindo direto, sem diálogo.

#### Scenario: Desativar pede confirmação
- **WHEN** o admin aciona "Desativar" em um usuário ativo
- **THEN** abre um diálogo com a ação descrita e o nome do usuário, e `api.patch` não foi chamado

#### Scenario: Confirmar desativação
- **WHEN** a pessoa confirma
- **THEN** `api.patch("/users/<id>", { isActive: false })` é chamado uma vez e a lista é recarregada

#### Scenario: Ativar sem diálogo
- **WHEN** o admin aciona "Ativar" em um usuário inativo
- **THEN** `api.patch("/users/<id>", { isActive: true })` é chamado sem abrir diálogo

### Requirement: A confirmação é de interface e não substitui a autorização do servidor
A confirmação SHALL NOT conceder nem presumir permissão: o papel e a ativação continuam decididos pelo backend. Se a API
recusar a ação, a tela SHALL exibir o erro conforme a regra de mensagens e a lista SHALL permanecer como estava.

#### Scenario: Servidor recusa
- **WHEN** a pessoa confirma a troca de papel e `PATCH /users/:id` responde 403
- **THEN** o diálogo fecha, a tela mostra um alerta com a mensagem de erro do `fallback` "Erro ao atualizar o usuário" e o
  seletor continua com o papel anterior

#### Scenario: Nenhuma regra de papel no cliente
- **WHEN** se procura em `users-list.tsx` por decisões de permissão além de desabilitar a própria linha (`isSelf`)
- **THEN** não existe nenhuma regra nova de papel no componente; ele só pergunta e repassa o valor à API

### Requirement: O diálogo de confirmação é reaproveitável
`ConfirmDialog` SHALL ficar em `components/ui/confirm-dialog.tsx`, compor apenas `ui/dialog` e `ui/button`, sem importar
componentes de domínio, e SHALL NOT exigir dependência nova.

#### Scenario: Sem dependência nova
- **WHEN** se compara `packages/frontend/package.json` e `yarn.lock` com a base
- **THEN** não há diferença

#### Scenario: Fronteira de `ui/`
- **WHEN** se procura `@/components/` em `components/ui/confirm-dialog.tsx` fora de `@/components/ui/`
- **THEN** a busca não devolve nenhum resultado
