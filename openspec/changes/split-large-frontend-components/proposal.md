# Proposal

## Why

Cinco arquivos do frontend concentram várias responsabilidades e são difíceis de ler, revisar e testar (contagem com
`wc -l`):

| Arquivo (`packages/frontend/src/`) | Linhas | O que mistura |
|---|---|---|
| `components/automations/connection-form-dialog.tsx` | 768 | schema Zod de 11 plataformas, montagem da credencial de cada plataforma com validação de campos obrigatórios, chamada `POST /automation/connections` e os campos de cada plataforma |
| `components/automations/automation-wizard.tsx` | 593 | schema, passos (`STEP_FIELDS`, `STEP_TITLES`), carga de opções ao abrir (3 `GET`), payload de `POST /campaigns`, ativação opcional (`PATCH /campaigns/:id/activate`) e o JSX dos 5 passos |
| `app/status/page.tsx` | 478 | a rota e mais três componentes no mesmo arquivo (`StatusIncidentHistory`, `StatusSubscribeForm`, `StatusAdminIncidents`), tipos, rótulos de severidade e polling de 30 s |
| `components/auth/register-form.tsx` | 473 | schema, requisitos e cálculo de força de senha, `PasswordToggle` e o formulário |
| `components/products/products-list.tsx` | 446 | estado de filtros e paginação, busca com debounce de 400 ms, carga de categorias, estatísticas e produtos, exclusão e mudança de status, cartões de estatística, listagem e paginação |

Quem mexe em um passo do assistente ou em uma plataforma de conexão reabre um arquivo de centenas de linhas, e a lógica
pura (montar credencial, calcular força de senha, montar payload) não tem teste porque está presa ao componente.

Correção de um número do pedido: o repositório tem **5** arquivos `*.test.ts(x)` do frontend commitados em
`origin/chore/organize-monorepo` (`auth-provider.test.tsx`, `api.test.ts`, `csv.test.ts`, `errors.test.ts`,
`utils.test.ts`). Os 13 que aparecem na árvore do dono incluem 8 ainda não commitados (por exemplo
`register-form.test.tsx`, `login-form.test.tsx`, os de `layout/` e `mobile-nav.test.tsx`).

## What Changes

Refatoração sem mudança de comportamento. Cada arquivo é dividido por **responsabilidade** (dados/hooks, esquema e
regras puras, formulário, apresentação), nunca por número de linhas; não há meta de linhas por arquivo.

- A lógica pura e os hooks extraídos ganham teste **antes** da extração (teste de caracterização contra o código
  atual, depois contra o código novo).
- Os componentes de entrada mantêm caminho, nome do export e props (`ConnectionFormDialog`, `AutomationWizard`,
  `RegisterForm`, `ProductsList` e o `export default` da rota `/status`), então nenhum importador muda.
- Textos, chaves de i18n (`next-intl` em `status/page.tsx`) e atributos de acessibilidade ficam idênticos; nenhuma
  string nova ou movida entre arquivos de `messages/`.
- Cada arquivo é uma entrega separada (um PR por arquivo, ou um commit por arquivo no mesmo PR), para reverter um sem
  o outro. Ordem sugerida: `status/page.tsx`, `products-list.tsx`, `connection-form-dialog.tsx`,
  `automation-wizard.tsx` e, por último, `register-form.tsx`.
- Fora de escopo: `components/ui/sidebar.tsx` e `components/ui/chart.tsx` (vêm do shadcn), traduzir os textos fixos em
  português de wizard, conexão, produtos e cadastro, e qualquer mudança de API ou de regra de negócio. Ver `design.md`
  para o desenho de cada divisão.

Pré-requisito de ambiente: o dono tem alterações locais não commitadas em `components/auth/register-form.tsx` e
`components/auth/login-form.tsx` (e o teste `register-form.test.tsx` ainda é arquivo novo da árvore dele). O executor
parte de uma branch limpa e espera conflitos de merge, principalmente em `register-form.tsx`; por isso ele vem por
último e só depois que o trabalho do dono em autenticação for integrado. Os outros quatro arquivos não têm alteração
local, mas `redesign-site-shadcn-style` (em aberto, 0/30) mexe em classes de `ui/` e telas e pode conflitar em
estilo. Registrar no PR os conflitos e como foram resolvidos.

Base da branch: não é `main`. Local e remoto, `main` está 37 commits atrás de `chore/organize-monorepo`; a branch
limpa deve sair de `origin/chore/organize-monorepo` (commit `0202405`). As specs desta change estão em arquivos ainda
não commitados da árvore do dono; ele precisa commitá-las na branch base antes de o executor começar.

## Capabilities

### New Capabilities
- `frontend-component-structure`: como componentes grandes do frontend são organizados (uma responsabilidade por
  arquivo, lógica pura testada, componentes de entrada estáveis) e o comportamento que a divisão deve preservar.

### Modified Capabilities
(nenhuma)

## Impact

- Arquivos divididos: os cinco da tabela. Novos arquivos em `components/automations/`, `components/status/`,
  `components/auth/` e `components/products/`, cada um com teste colocado ao lado quando tem lógica.
- `app/status/page.tsx` passa a só montar a página; o resto vai para `components/status/`.
- Sem mudança de rota, API, banco, i18n ou variável de ambiente. Sem **BREAKING**.
