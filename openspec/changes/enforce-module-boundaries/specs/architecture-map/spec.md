## ADDED Requirements

### Requirement: `docs/ARCHITECTURE.md` mapeia os módulos em uma linha cada
`docs/ARCHITECTURE.md` SHALL ter no máximo 250 linhas e listar cada diretório de `packages/backend/src/modules/` (incluindo
`shared`) em exatamente uma linha, com a responsabilidade do módulo e de quais módulos ele depende, mais uma linha para
`src/config/` e uma seção curta do frontend (`app/`, `components/` por domínio, `lib/`).

#### Scenario: Todos os módulos presentes
- **WHEN** se compara a lista de diretórios de `packages/backend/src/modules/` com as linhas de módulo do documento
- **THEN** cada diretório aparece em exatamente uma linha e nenhum módulo inexistente é citado

#### Scenario: Tamanho
- **WHEN** se executa `wc -l docs/ARCHITECTURE.md`
- **THEN** o resultado é no máximo 250

### Requirement: As dependências do mapa vêm do código, não de memória
As relações "depende de" do documento SHALL ser as arestas de import estáticas entre módulos que a ferramenta de verificação
de dependências reporta, e as descrições SHALL vir de consultas ao `graphify` feitas depois de `graphify update .`.

#### Scenario: Arestas conferem com a verificação
- **WHEN** se compara a lista "depende de" de cada linha com a saída da ferramenta de dependências para aquele módulo
- **THEN** as duas listas são iguais (por exemplo `campaigns` depende de `auth`, `affiliate-links`, `automation` e `content`)

#### Scenario: Grafo atualizado antes de consultar
- **WHEN** o mapa é escrito
- **THEN** `graphify-out/GRAPH_REPORT.md` mostra o commit atual do repositório em "Built from commit"

### Requirement: O mapa está no índice e é citado onde se lê
`docs/README.md` SHALL ter uma linha para `ARCHITECTURE.md`, e `packages/backend/CLAUDE.md` SHALL apontar para o mapa e para
a regra de fronteiras entre módulos.

#### Scenario: Índice
- **WHEN** se procura `ARCHITECTURE.md` em `docs/README.md`
- **THEN** há exatamente uma linha com o link

#### Scenario: Ponteiro no CLAUDE.md do backend
- **WHEN** se procura `ARCHITECTURE.md` e `check:boundaries` em `packages/backend/CLAUDE.md`
- **THEN** ambos aparecem
