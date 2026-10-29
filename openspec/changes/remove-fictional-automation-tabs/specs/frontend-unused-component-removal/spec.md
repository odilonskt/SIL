## ADDED Requirements

### Requirement: Componente do frontend sem importador é removido depois de conferido
Um componente em `packages/frontend/src` que nenhum arquivo importa (nem por nome, nem por caminho, nem por `import()`
dinâmico, nem em testes) SHALL ser removido em vez de mantido. A remoção SHALL ser precedida por uma nova conferência por
busca, na própria tarefa, e SHALL deixar `type-check`, `test` e `build` do frontend passando. Arquivos que outra change
aberta já remove SHALL ficar fora desta.

#### Scenario: `SocialConnections` removido
- **WHEN** se procura `social-connections` e `SocialConnections` em `packages/frontend/src`
- **THEN** a busca não devolve nenhum resultado e o arquivo `components/settings/social-connections.tsx` não existe

#### Scenario: Nada quebra com a remoção
- **WHEN** se executam `type-check`, `test` e `build` em `packages/frontend` depois da remoção
- **THEN** os três terminam com código de saída 0

#### Scenario: Arquivos de outras changes ficam intactos
- **WHEN** se compara o diff desta change com a base
- **THEN** ele não contém `components/Avata/page.tsx`, `components/AuthActions.tsx`, `app/HeardPage.tsx`,
  `components/magicui/animated-theme-toggler.tsx` nem `design-system/example-button.tsx`
