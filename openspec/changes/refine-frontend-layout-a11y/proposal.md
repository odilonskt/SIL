# Proposal

## Why

O mockup "SaaS de Afiliados" (11 telas, cada uma em desktop e mobile) pede uma interface limpa, acessível, responsiva
e com bastante espaço entre os componentes. O frontend atual já tem Landing, Login, Cadastro e o shell do dashboard,
mas tem lacunas verificáveis: o cabeçalho público não tem navegação abaixo de `md`, o shell do dashboard esconde a
busca abaixo de `sm`, os formulários de autenticação não associam mensagens de erro aos campos, não há skip link, e o
espaçamento é decidido tela a tela com valores soltos. A spec `frontend-accessible-motion` só cobre telas
autenticadas do dashboard; páginas públicas e de autenticação ficaram sem contrato.

## What Changes

Primeira fatia, restrita à fundação e a quatro áreas: Landing, Login (incluindo o passo de 2FA), Cadastro e shell do
dashboard.

- Escala de espaçamento ("respiro") nomeada em `globals.css` e aplicada às áreas da fatia, em vez de valores soltos.
- Navegação do cabeçalho público acessível em todas as larguras (menu para telas pequenas) e busca do shell do
  dashboard acessível abaixo de `sm`.
- Alvos de toque de pelo menos 44 px em ponteiro grosseiro, sem rolagem horizontal a partir de 320 px, e conteúdo que
  continua utilizável com zoom de 200%.
- Base de acessibilidade: skip link, landmarks, erro de formulário associado ao campo (`aria-invalid`,
  `aria-describedby`) e anunciado, contador de notificações com nome acessível, indicador de foco com contraste
  suficiente nos dois temas e texto secundário com contraste suficiente sobre fundos `muted`.
- Posicionamento que depende do lado (ícones em campos, controles no canto) passa a seguir a direção do texto, porque o
  app já suporta árabe (`dir` definido em `app/layout.tsx`).
- Os requisitos de teclado, contraste e movimento reduzido de `frontend-accessible-motion` passam a valer também
  para as páginas públicas e de autenticação desta fatia.
- Verificação repetível: testes de componente para o que é estrutural e uma auditoria em navegador real (larguras,
  foco, contraste) para o que o jsdom não mede.

Mantém a marca atual ("FeedBack Pro"), os tokens semânticos do `globals.css` e os componentes `ui/`. Sem **BREAKING**.

## Capabilities

### New Capabilities
- `frontend-layout-rhythm`: espaçamento consistente entre componentes, comportamento responsivo (sem rolagem
  horizontal, navegação sempre alcançável, alvos de toque) nas telas públicas, de autenticação e no shell do dashboard.
- `frontend-accessible-structure`: landmarks, skip link, formulários com erro associado e anunciado, nomes acessíveis
  e indicadores de foco e contraste nas mesmas telas.

### Modified Capabilities
<!-- Nenhuma. `frontend-accessible-motion` não muda: o que ela já exige (teclado, contraste, movimento reduzido) é
     reaproveitado por referência na nova capability, sem reescrever seus requisitos. -->

## Impact

- **Frontend** (`packages/frontend`): `globals.css` (tokens de espaçamento e de foco), `components/ui/` (`button`,
  `input`, `card`, `label`/campo de formulário), `components/home/site-header.tsx` e demais seções da Landing,
  `components/auth/login-form.tsx` e `register-form.tsx`, `components/layout/dashboard-shell.tsx` e
  `app-sidebar.tsx`, `app/layout.tsx` (skip link).
- **Dependências:** `axe-core` como devDependency para a auditoria em navegador (versão e compatibilidade a conferir
  na implementação).
- **Backend e API:** nenhum impacto. **Banco:** nenhum.
- **Fora de escopo:** trocar a marca para "Fluxo", fontes e paleta do mockup (conflitaria com a change
  `update-branding-favicon`); transformar o Cadastro em fluxo de 3 passos (muda comportamento, não só aparência);
  Blog, Feed, Docs, Ajuda, Termos, Apoie o projeto e Minha conta, que viram changes seguintes; o conteúdo da página
  `/dashboard` além do shell.
