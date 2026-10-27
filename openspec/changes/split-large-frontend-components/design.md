# Design

## Princípios

1. Dividir pela razão de mudar: quem mexe em regra de negócio (credencial, payload, força de senha) não precisa
   abrir JSX, e quem mexe em layout não precisa abrir regra.
2. Teste primeiro: a lógica pura é coberta contra o código atual **antes** de ser movida. O teste não muda na
   extração; se precisar mudar, a extração alterou comportamento.
3. Pasta e nomes: arquivos em kebab-case ao lado do componente de origem; `app/status/page.tsx` é a exceção porque
   `page.tsx` é rota, então os componentes dele vão para `components/status/`.

## Desenho por arquivo

Os nomes abaixo são a proposta; o executor pode ajustar nomes, não as fronteiras.

- **`connection-form-dialog.tsx`**
  - `connection-schema.ts`: `connectionSchema` e o tipo `ConnectionFormData` (as 11 plataformas e os campos opcionais).
  - `build-connection-credential.ts`: função pura `(data) => { credential } | { error }`, com as mesmas mensagens de
    erro e os mesmos campos obrigatórios de hoje, uma ramificação por plataforma. No código atual `NOTION` é o `else`
    final (as outras dez têm `else if` explícito) e todas validam campos obrigatórios; a função nova preserva o
    resultado de cada plataforma, e o teste da `NOTION` fixa que o ramo final continua valendo só para ela.
  - `connection-platform-fields.tsx`: os campos de cada plataforma (JSX), recebendo `register`, `control`, `errors`.
  - `connection-form-dialog.tsx`: casca com `Dialog`, `useForm`, estado de salvando/erro e o `POST`.
- **`automation-wizard.tsx`**
  - `wizard-schema.ts`: `wizardSchema`, `WizardFormData`, `STEP_FIELDS`, `STEP_TITLES`.
  - `use-wizard-options.ts`: hook que, ao abrir, busca conexões (excluindo `TIKTOK_SHOP`), templates e produtos
    (`limit: 100`) e devolve as três listas; mantém o `catch` silencioso atual.
  - `to-campaign-payload.ts`: função pura que converte o formulário (strings) no corpo do `POST /campaigns`
    (número só quando preenchido).
  - `wizard-steps/`: um arquivo por passo (canal, produtos, conteúdo, programação, revisão), só apresentação.
  - `automation-wizard.tsx`: navegação (`goNext`/`goBack` com `trigger(STEP_FIELDS[step])`), salvar rascunho e salvar
    e ativar (se a ativação falhar, o rascunho fica salvo e aparece o aviso).
- **`app/status/page.tsx`**
  - `components/status/status-types.ts` (tipos, rótulos e variantes de severidade, `POLL_INTERVAL_MS`),
    `status-incident-history.tsx`, `status-subscribe-form.tsx`, `status-admin-incidents.tsx`, e a página
    (`StatusPage`, com o polling de `/status`) que fica em `page.tsx` só para montar a tela.
- **`register-form.tsx`**
  - `register-schema.ts` (schema e tipo), `password-strength.ts` (`passwordRequirements`, `checkPasswordStrength`,
    `getPasswordStrengthLabel`, `getPasswordStrengthColor`: 5 critérios de 20 pontos, `< 40` fraca, `< 80` média, senão
    forte), `password-toggle.tsx` e o formulário.
- **`products-list.tsx`**
  - `use-products-list.ts`: estado de busca (com debounce de 400 ms e volta à página 1), categoria, página,
    `loadProducts`, `handleDelete`, `handleStatusChange`. Os filtros continuam indo ao backend como query params
    (regra do `packages/frontend/CLAUDE.md`: nunca filtrar lista no cliente).
  - `product-format.ts`: `formatPrice`, `STATUS_LABEL`, `STATUS_VARIANT`, `PAGE_SIZE`.
  - `product-stats-cards.tsx`, `products-pagination.tsx` e o cartão de produto (apresentação).

## Riscos

- Mudar sem querer a ordem de efeitos (carga ao abrir, debounce): coberto pelos testes de hook e do componente de
  entrada que verificam as chamadas a `api` (ordem e parâmetros).
- Perder um `aria-*`, `htmlFor`/`id` ou `role="alert"` ao mover JSX: o teste do componente de entrada consulta por
  papel e nome acessível, e a revisão compara o JSX movido com o original.
- Conflito com o trabalho local do dono em `register-form.tsx`: mitigado deixando-o por último.
