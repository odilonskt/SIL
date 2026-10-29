# Design

## Decisões, com recomendação

### D1. Quais status deixam o texto do servidor chegar à tela (DECIDIDA: recomendação aceita pelo dono)

Decisão do dono: texto do servidor em **400, 403, 409, 422 e 429**; primeira mensagem se for array; não vazio; até 200
caracteres. Todo o resto devolve o `fallback` do chamador. A lista vive numa constante
(`SERVER_MESSAGE_STATUSES = [400, 403, 409, 422, 429]`), então mudar a decisão é uma linha. O texto abaixo é o histórico
da análise: onde diz "só 400/409/422", vale a decisão acima.

Efeito colateral levantado pela leitura do backend (para o dono saber o que a regra esconde):

| Status | Exemplos reais no backend | Com a regra, a tela mostra |
|---|---|---|
| 401 | `Credenciais inválidas`, `Código de verificação inválido`, `Senha atual incorreta` (`auth.service.ts`) | o `fallback` do chamador |
| 403 | `Limite de N publicações por mês do seu plano atingido`, `Assinatura ativa necessária para gerar links de afiliado`, `Acesso restrito a administradores` (`plan-access.service.ts`, `roles.guard.ts`) | o `fallback` do chamador |
| 404 / 429 | recurso inexistente; limite de requisições | o `fallback` do chamador |

Mitigação já incluída: login e troca de senha tratam o 401 pelo status (tarefa 2.4), então "Credenciais inválidas" e
"Senha atual incorreta" continuam corretos, e a tela de login deixa de dizer "Credenciais inválidas" em um 500. O 2FA já
tem fallback próprio ("Código inválido").

**Recomendação:** manter a regra como pedida e **acrescentar 403 e 429** se o dono considerar que a mensagem de limite
de plano ("Limite de N publicações...") é informação que o usuário precisa ver. Motivo: os textos 403/429 do backend
são escritos por nós em português (não vêm de exceção interna), e sem eles o usuário que bate no limite do plano lê só
"Erro ao gerar o link", sem saber que a solução é assinar. Sem esta decisão, a spec vale como escrita (só 400/409/422).

### D2. Convivência com `harden-frontend-headers-and-csp` e com as fronteiras de rota

- `harden-frontend-headers-and-csp` (tarefas 1.4 e 3.4) muda a mesma função: texto do backend só para "4xx" e até 200
  caracteres. A regra desta change é um **subconjunto estrito** (400/409/422 mais o mesmo teto de 200), então os cenários
  daquela (400 curto passa; 500 e 400 com 201 caracteres usam o `fallback`) continuam verdadeiros. Em qualquer ordem:
  quem vier depois reaproveita o teste de 200 caracteres e só altera o predicado de status. Ao arquivar, a requisito
  "Mensagens de erro do backend limitadas" daquela change e o desta devem ser reconciliados (a versão desta é a final).
  Esta change **não** edita os arquivos daquela.
- #226 (`add-route-error-boundaries`; a change ainda não está na `main` nem em branch local ou remota, só a issue) e #244:
  as fronteiras de rota (`error.tsx`, `global-error.tsx`) mostram texto traduzido e **nunca** `error.message`,
  `digest` ou `stack`; #244 pede `retry()` no lugar de `reset()`. Esta change não contradiz: o `LoadError` recebe só
  uma `string` já filtrada (de `getApiErrorMessage` ou texto fixo), nunca um objeto `Error`, e seu "Tentar novamente" chama
  a função de recarga do próprio componente (não `reset`/`retry` do Next). As duas camadas coexistem: erro de
  carregamento de um bloco fica no bloco (esta change); erro de renderização derruba só a rota (#226/#244).

### D3. Um único componente de erro com retry: `LoadError`

Levantamento em `components/ui` e `components/layout`: `ui/alert.tsx` (`Alert`, `role="alert"`, variante `destructive`),
`ui/skeleton.tsx`, `ui/button.tsx`; nenhum componente de erro com retry (`grep -rn "Tentar novamente" packages/frontend/src`
não devolve nada hoje; as fronteiras de rota da #226 ainda não existem). Logo: um componente novo, mínimo, em `components/ui/load-error.tsx`,
**compondo** `Alert` + `Button`: props `message: string`, `onRetry: () => void`, `isRetrying?: boolean`. É a única peça nova de
erro; as quatro telas e o `SessionRequired` o usam.

Colisão conhecida: a tarefa 2.5 de `redesign-site-shadcn-style` (e a #47) quer "um componente de estado vazio/erro/carregamento".
Regra: se ele já existir quando esta change for executada, a tarefa 1.2 manda reaproveitá-lo e o `LoadError` **não é criado**;
se não existir, o `LoadError` fica pequeno e a redesign o absorve (um arquivo; os consumidores importam só dele).

### D4. Sessão: `SessionRequired` e `sessionCheckFailed`

Doze telas repetem o mesmo `<p>Você precisa estar logado...</p>`. Um componente pequeno em `components/auth/session-required.tsx`
(prop `message` com o contexto de cada tela, mais o link para `/login`) substitui as doze cópias. O `AuthProvider`
(`checkAuth` e `refreshUser`) passa a expor `sessionCheckFailed: boolean` (verdadeiro quando `/auth/me` falha **sem** ser
401: rede, timeout, 5xx; falso em 401, que é "visitante normal"). Com ele, `SessionRequired` mostra "Não foi possível
verificar sua sessão" + "Tentar novamente" (`refreshUser`, pelo mesmo `LoadError` da D3), em vez de mandar para o login quem só está com a rede caída.
Não há retorno automático à página de origem (o `login-form` não lê `?next=`): fora de escopo.

### D5. Confirmação com o `ui/dialog`, sem pacote novo

`@radix-ui/react-alert-dialog` não está em `package.json` e `yarn.lock` é bloqueado. O `ui/dialog` (Radix Dialog) já dá
`role="dialog"`, título e descrição ligados por `aria-labelledby`/`aria-describedby`, foco preso, fechar com Escape e
devolução de foco. `ConfirmDialog` (`components/ui/confirm-dialog.tsx`) compõe `Dialog` + `Button`: props `open`, `title`,
`description`, `confirmLabel`, `destructive?`, `isPending?`, `onConfirm`, `onCancel`; o foco inicial vai para "Cancelar"
(ação segura). Foi feito reutilizável porque oito arquivos ainda usam `window.confirm` (achado fora do escopo, abaixo),
mas esta change só o aplica em `users-list.tsx`.
Em `users-list`: o `Select` continua controlado por `target.role`, então a escolha só vira estado pendente
(`{ target, role }`) e o valor exibido só muda depois de confirmar e de a API responder. Confirmação para: qualquer troca de
papel (texto reforçado quando o novo papel é `ADMIN`: concede acesso total) e desativar. Ativar não pede (reversível, sem
risco). Lembrete: o servidor decide; um 403 volta como erro na lista. Não há mudança de permissão aqui.

### D6. i18n: português fixo nos textos novos (decisão do dono)

O app logado é em português fixo: só 16 dos 182 arquivos `.ts/.tsx` fora de testes usam `next-intl` (a #151 conta 13 em
`components/home` mais `status`; esta sessão contou também `layout.tsx`, `auth-shell.tsx` e `i18n/request.ts`) e as 38
telas que chamam `getApiErrorMessage` têm o `fallback` escrito em português dentro do componente.

**Recomendação:** os textos novos ficam em português, no próprio componente (ou como constante exportada do componente
novo), e a migração para `messages/` fica na #151. Motivos: (1) pôr só estes textos em `messages/` faria cada tela
misturar idiomas (o título em português e o botão "Tentar novamente" em japonês), contra a regra da #119/#151 de "tela em
português fixo continua assim até a issue de i18n, sem misturar idiomas"; (2) o teste de paridade de chaves
(`src/i18n/messages.test.ts`) exigiria cerca de 25 textos × 7 idiomas, com revisão de árabe (RTL), para telas que ainda
não são traduzidas; (3) com os textos concentrados em 3 componentes pequenos (`LoadError`, `ConfirmDialog`,
`SessionRequired`, cujos textos chegam por props) e em `lib/errors.ts`, a extração da #151 é mecânica. Alternativa:
`messages/` em 7 idiomas agora; só faz sentido se a #151 escolher a opção A (todos os idiomas de uma vez). A tarefa 8.3
confirma que nenhum `messages/*.json` foi tocado; se o dono decidir pela alternativa, ela vira um grupo de tarefas novo.

### D7. Estrelas: rádios nativos

`StarRatingInput` usa `<button role="radio">`, que não tem as setas de um grupo de rádio nem foco visível.
`@radix-ui/react-radio-group` não está instalado. A solução sem dependência é o próprio navegador: um `<fieldset>` com
`<legend class="sr-only">Nota</legend>` e cinco `<input type="radio" class="sr-only peer">` com o `name` único do grupo
(`useId`), cada um dentro de `<label>` com a estrela; setas, Tab em um só item do grupo e o estado `checked` vêm de
graça, e o foco aparece por `has-[:focus-visible]:ring-2 ring-ring` no `label` (token semântico). A interface
(`value`, `onChange`, `disabled`) e o nome acessível "N estrela(s)" ficam iguais, então `feedback-form-dialog.tsx` não muda.

### D8. `errorMessage` do log de bots

`log.errorMessage` (linha 193) não passa por `getApiErrorMessage`: é um campo persistido pelos publishers, que escrevem
textos curtos fixos em português (`publisher-errors.ts`, `sales-posts.service.ts`: "Falha de rede ao contatar X",
"Credencial de X inválida", "Erro inesperado ao publicar"). A tela é só de admin. A regra do item 1 (status) não se aplica;
aplica-se o mesmo **teto de 200 caracteres** e o texto continua visível, porque é o que o admin precisa para diagnosticar.
Se o dono preferir esconder o campo, é uma linha.

## Sobreposições e limites

- `redesign-site-shadcn-style`: Landing e Dashboard (visual) são dela. Aqui só se mexe em **comportamento** de
  `stats-cards.tsx`, `marketplace-carousel.tsx` e `activity-feed.tsx` (estado de erro, nomes acessíveis): nenhuma classe
  de espaçamento, cor ou tipografia muda, nem os textos existentes. Se a fase 5 dela rodar antes, rebasear;
  conflito esperado só nos três arquivos acima.
- `remove-fictional-automation-tabs` (irmã): mexe em `automations-page.tsx` (título `h1` -> `h2`); esta change mexe na
  mensagem "Você precisa estar logado" do mesmo arquivo. Linhas diferentes. Se a irmã já rodou, trocar também o bloco de
  erro de `dynamic-dashboard.tsx` por `LoadError`.
- `rename-misplaced-frontend-components`: não há arquivo em comum (ela move `Header/page.tsx`, remove `Avata`,
  `AuthActions`, `HeardPage`). `app/**/page.tsx` não é editado aqui.
- `split-large-frontend-components` (PR #246, rascunho): `products-list.tsx` e `register-form.tsx` estão no grupo dela e
  também na lista de "Você precisa estar logado" (`products-list.tsx:168`). Para não conflitar com a divisão, o
  `SessionRequired` de `products-list.tsx` é aplicado **depois** daquele PR ser integrado (tarefa 7.4 trata como pendente
  se ainda não estiver); os outros 11 não dependem.
- #142: camada de dados, `loading.tsx`/`error.tsx`, cache e retry automático. `stats-cards.tsx` será migrado por ela;
  o `LoadError` com `onRetry` continua valendo (o retry passa a ser `refetch`). Nenhum `react-query` aqui.
- #151: ver D6.

## O que NÃO está no escopo

- Visual da Landing e do Dashboard, tipografia, espaçamento e cores (redesign).
- Camada de dados, deduplicação, `loading.tsx`, `error.tsx`, `not-found.tsx` (#142, #226, #244).
- Migrar textos do app logado para `messages/` (#151).
- Telas de acesso negado (`RequireRole`: "Você não tem permissão", `users-list`/`bots-admin-page`: "Acesso restrito")
  continuam sem link de volta; só o "não logado" é tratado.
- Retorno à página de origem após o login (`?next=`).
- Tamanho do alvo de toque dos indicadores do carrossel (hoje `h-2`): nomear os indicadores é o pedido; aumentar a área é
  decisão de visual do redesign (WCAG 2.5.8).
- Substituir `window.confirm` nos 8 arquivos (o `ConfirmDialog` fica pronto para isso).
- Qualquer mudança de backend, inclusive trocar status HTTP de erros de negócio (por exemplo limite de plano de 403 para
  409/422), alternativa que também resolveria D1 e é decisão do `backend`.
- Autorização: continua só no servidor; a confirmação é de interface.

## Achados fora do escopo (candidatos a issue própria, sem ação nesta change)

1. **Cobrança lida da URL**: `components/settings/billing-page.tsx:50-57,66-67,129` mostra "Pagamento aprovado! Seu plano deve
   atualizar em instantes." quando a URL traz `?status=success`, sem confirmar com o servidor; qualquer pessoa abre a URL.
2. **Limites de plano copiados no front**: `components/support/help-center.tsx:67-80` fixa "5.000 no Profissional, 50.000 na
   Agência" em texto da Central de Ajuda; o valor mora no banco e vai divergir (regra do repo: decisão de plano só no
   servidor, via `PlanAccessService`).
3. **`window.confirm`** em 8 arquivos: `automations/connections-section.tsx`, `automations/templates-section.tsx`,
   `feedback/feedback-list.tsx`, `legal/terms-admin-notice.tsx`, `products/categories-manager-dialog.tsx`,
   `products/products-list.tsx`, `settings/api-keys-section.tsx` e `settings/social-connections.tsx` (este último some com a
   `remove-fictional-automation-tabs`, ficando 7). Não acessível, não estilizável e bloqueável pelo navegador.
4. **`proxy.ts`**: o que "só dá `console.log`" é `packages/frontend/proxy.ts` (raiz do pacote, no Git; `matcher` para `/api`
   e `/dashboard`); o `src/proxy.ts` é o que decide idioma por IP (geoip). A remoção do arquivo da raiz já está em
   `harden-frontend-headers-and-csp`; a falta de proteção de rota no servidor segue fora de escopo lá também.
5. **Rotas duplicadas**: `/users` e `/admin/users` renderizam o mesmo `UsersList`; `/bots` e `/admin/bots` o mesmo
   `BotsAdminPage`. Duas URLs para a mesma tela admin, uma com `Header` e outra sob o layout admin: decidir qual é canônica.
6. **Placeholder em página legal**: `app/terms/page.tsx:98` e `app/privacy/page.tsx:97` publicam o texto literal
   "[e-mail de contato a definir]". Decisão do dono (qual e-mail), não de código.

## Riscos

- Esconder o texto do servidor em 401/403/404/429 pode piorar mensagens de limite de plano: ver D1 (recomendação de incluir 403/429).
- `sessionCheckFailed` muda o contrato do `AuthProvider` (campo novo, aditivo); os testes que mockam `useAuth` com um objeto
  parcial continuam válidos porque o campo é opcional na leitura (`?? false`).
- Estrelas com rádio nativo mudam o DOM; o teste da tarefa 6.1 trava o comportamento (valor, setas, desabilitado).
