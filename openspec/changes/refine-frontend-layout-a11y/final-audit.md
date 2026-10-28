# Auditoria final

Gerada em 2026-10-26 com `packages/frontend/scripts/a11y-audit.js` (axe-core 4.14.0 + medições próprias) no Chromium do
`playwright-cli`, contra **`http://localhost:3000`** (com hidratação; ver a ressalva da linha de base sobre
`127.0.0.1`), idioma `pt` salvo onde indicado, tema forçado pela classe `dark` do `<html>`. Compare com
`baseline-audit.md` (feita só sobre HTML de servidor e, por isso, parcialmente comparável).

## Resultado por tela da fatia

"axe" = violações sérias ou críticas. "< 24 px" = controles acionáveis com menor lado abaixo de 24 px (medição
refinada: exclui `<input>` escondido do Radix, skip link sem foco e links dentro de frase; checkbox conta pelo rótulo).
Foco = contraste do anel do primeiro controle que recebe Tab (meta ≥ 3:1).

| Tela | Larguras (px) | Temas | Rolagem horizontal | < 24 px | Foco | axe |
|---|---|---|---|---|---|---|
| `/` Landing | 320, 390, 640, 768, 1024, 1440 | claro, escuro | não | 0 | 4,88 / 4,18 | 0 |
| `/login` | 320, 390, 640, 768, 1440 | claro, escuro | não | 0 | 4,88 / 4,18 | 0 |
| `/login` passo 2FA (resposta de login simulada no navegador) | 390, 1440 | claro, escuro | não | 0 | 4,88 / 4,12 | 0 |
| `/register` | 320, 390, 640, 768, 1440 | claro, escuro | não | 0 | 4,88 / 4,18 | 0 |
| `/login` e `/register` em árabe (RTL) | 390, 1440 | claro, escuro | não | 0 | 4,88 / 4,18 | 0 |
| `/dashboard` (shell: cabeçalho e barra lateral) | 320, 390, 768, 1440 | claro, escuro | não | 0 | 4,88 / 4,18 | 0 no escopo do shell |
| Landing com o menu móvel aberto | 390 | escuro | não | 0 | 4,55 | 0 |

- **Zoom de 200%:** medido como largura de 640 px (1280 px a 200%), sem rolagem horizontal e sem corte.
- **Toque (`--mobile`, ponteiro grosseiro):** em `/`, `/login` e `/register` o único controle abaixo de 44 px é o skip link
  (só aparece com foco de teclado). Antes da correção também apareciam as logos do cabeçalho e do rodapé.
- **`/dashboard` completo:** o axe ainda aponta `button-name` (8 a 10 nós) e `target-size` (5 a 7) no **conteúdo** da
  página (pontos e setas do carrossel "Marketplaces Integrados"). Isso é conteúdo de `/dashboard` além do shell, fora
  de escopo (ver `proposal.md`), e vira follow-up. A auditoria restrita a `header` e `[data-sidebar]` dá 0 em todas as
  larguras e temas.

## Comparação com a linha de base

| Item | Antes | Depois |
|---|---|---|
| Anel de foco, tema claro | 2,58:1 | 4,88:1 |
| Landing, rolagem horizontal | sim a 320 (376 px) e 768 (816 px) | não |
| `/login`, `/register`: axe | `target-size` (1 e 2 nós), `aria-progressbar-name` (1) | 0 |
| Landing: axe | `aria-prohibited-attr` (6), `label-content-name-mismatch` (1) | 0 |
| Menor controle (medição bruta) | 13×13 px (checkbox escondido) | nenhum abaixo de 24 px |
| Dashboard | não medido (sem sessão) | sem rolagem horizontal; barra lateral deixou de cobrir o conteúdo |

## Defeitos encontrados na implementação (além da linha de base)

- `127.0.0.1:3000` não hidrata no `next dev` (Next 16, `allowedDevOrigins`): a linha de base original não via componentes
  de cliente. Documentado em `docs/FRONTEND_UI.md`.
- `ui/sidebar.tsx` usava `w-[--sidebar-width]` (sintaxe do Tailwind 3). No Tailwind 4 isso não resolve: o espaço da
  barra lateral tinha largura 0 e ela cobria o conteúdo do dashboard a partir de `md`. Corrigido para
  `w-(--sidebar-width)`. Efeito anterior a esta change.
- Cabeçalho do shell estourava a janela a 320 px e a 768 px (com a barra aberta): título com `truncate`, bloco da direita
  `shrink-0`, busca inline só a partir de `lg`, e `min-w-0` no `SidebarInset`.
- Fechar o menu lateral em tela pequena não devolvia o foco ao botão (Radix sem `Dialog.Trigger`): corrigido com
  `onCloseAutoFocus` no `Sheet` da barra.
- Botão de fechar do `Sheet` tinha 16×16 px e `right-4` fixo; link "Esqueceu a senha?" tinha 20 px de altura; logos de
  cabeçalho e rodapé abaixo de 44 px em toque; `AuthVisualPanel` com `border-l` fixo.

## Evidência por requisito

| Requisito (spec) | Evidência |
|---|---|
| layout-rhythm: escala nomeada | Tokens `gutter`, `card`, `section` emitidos e com degrau responsivo (sonda de variáveis a 390 e 1440 px); usados nas seções da Landing, Login, Cadastro e shell. Gaps de irmãos na escala 2/4/6/8 por revisão de código dos subagentes, não medida |
| layout-rhythm: medida de leitura | Landing a 1440 px: 17 parágrafos longos, maior medida 65 ch (meta 45 a 75) |
| layout-rhythm: sem rolagem horizontal | Matriz acima, incluindo 320 px e 640 px (zoom de 200%) |
| layout-rhythm: navegação alcançável | Landing: menu móvel com os 4 destinos + Entrar + Cadastrar + idioma; abre e fecha por teclado e devolve o foco. Dashboard: busca como segunda linha abaixo de `lg`; menu lateral por teclado |
| layout-rhythm: RTL | `/login` e `/register` em árabe: layout espelhado (captura), alternador e ícones no lado inicial/final; menu móvel abre pelo lado oposto (relato do subagente, não recapturado) |
| layout-rhythm: alvos de toque | `Button`/`Input`/logos a 44 px com `pointer-coarse`; medido em emulação de toque |
| accessible-structure: teclado, contraste, movimento | Tab/skip link em `/login`, `/register`; axe sem `color-contrast` nos dois temas; movimento reduzido pela regra global já existente em `globals.css` (não reexecutada nesta auditoria) |
| accessible-structure: landmarks e skip link | Landing: 1 `header`, `nav` com nomes distintos (Principal, Produto, Empresa), 1 `main#conteudo-principal`, 1 `footer`; Login, Cadastro e dashboard: skip link + `main`; Tab foca o skip link e Enter leva o foco ao `main` |
| accessible-structure: erros de formulário | Testes de componente (`login-form.test.tsx`, `register-form.test.tsx`): `aria-invalid`, `aria-describedby`, foco no primeiro inválido, erro de servidor em `role="alert"`, senha limpa. Não exercitado no navegador com erro real |
| accessible-structure: nome e estado | Testes: `aria-pressed` no mostrar senha, link de notificações "Notificações, N não lidas", barra com `aria-current` |
| accessible-structure: foco visível | Anel ≥ 4,12:1 em todas as telas e temas |
| accessible-structure: idioma do texto novo | `Nav.skipToContent`, `Nav.menu`, `Nav.menuTitle` nos 7 idiomas, com teste de paridade do namespace `Nav`; textos de Login, Cadastro e shell em português, como o restante dessas telas |

## Limitações e dívidas conhecidas (fora desta change)

- `es`, `zh`, `ja`, `ko` e `ar` não têm 79 chaves da Landing; nesses idiomas a Landing mostra erro de mensagem ausente
  (não é regressão). Traduções novas de `es`, `zh`, `ja`, `ko` e `ar` precisam de revisão nativa.
- Telas de texto fixo em português dentro de página RTL mostram pontuação invertida (`?Esqueceu a senha`).
- `components/Header` (usado em `/products` e vizinhas) estoura a janela a 1440 px; `/products` no tema escuro tem uma
  violação `color-contrast` (tokens do escuro não foram alterados).
- Mesma sintaxe do Tailwind 3 (`[--var]`) ainda em `ui/select.tsx`, `ui/dropdown-menu.tsx` e `ui/chart.tsx`.
- Carrossel do `/dashboard`: pontos e setas sem nome e com alvo de 8 px.
- Setas de hover (`group-hover:translate-x-1`) da Landing não são espelhadas em RTL.
- `ui/sheet.tsx`: texto "Fechar" fixo em português.
- Lint do frontend: 77 erros pré-existentes em 41 arquivos (7 em arquivos tocados por esta change, nenhum introduzido:
  ícones de marca deprecados do `site-footer` e uma prop opcional do `dashboard-shell`).
- Não exercitado: erro de validação real no navegador, 2FA com conta real, tema escuro em árabe na Landing.

## Amostra fora da fatia (7.2)

`/products`, `/blog`, `/help`, `/terms` a 390 e 1440 px, nos dois temas: axe sem violações novas; foco em 4,81 a 4,88
(claro) e 4,18 a 4,24 (escuro); `/help` e `/terms` com 1 a 3 links de texto abaixo de 24 px (links de rodapé de página, não
tocados). `/products` a 1440 px tem rolagem horizontal pelo `components/Header` (não modificado) e uma violação
`color-contrast` no tema escuro (tokens do escuro intactos). Nenhuma regressão visual evidente do ajuste de `--ring` e
`--muted-foreground`.
