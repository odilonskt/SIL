## Why

A issue #132 ("ui: Login conforme o design") pedia alinhar o Login ao mockup (tela dividida: coluna do formulário + painel decorativo à direita). O dono do produto agora pede o contrário: tirar essa ideia e adotar um formato **minimalista, com cara de shadcn** (cartão centralizado, como os blocos `login-01`/`login-03`). Esta change registra a decisão: nesse ponto, o pedido do dono substitui o mockup da #132.

Estado atual (verificado): `components/auth/login-form.tsx` renderiza `AuthShell` + coluna de 560 px + `AuthVisualPanel` (barras decorativas e texto de marketing, oculto abaixo de `lg`), ícone circular no cabeçalho, título "Bem-vindo de volta", campos com ícones, `Alert` com animação `slide-in-from-top` e provedores OAuth em grade de 3 colunas depois do formulário. O passo de 2FA vive no mesmo componente.

## What Changes

- `login-form.tsx` passa a renderizar uma única tela centralizada: marca discreta (logo + nome SIL) acima de um `Card` de largura máxima 24rem, fundo `bg-background`, sem painel lateral, sem ilustração e sem texto de marketing.
- Cartão: `CardHeader` com título "Entrar" (único `h1`) e descrição curta; `CardContent` com os botões sociais (`Button variant="outline"`, empilhados), `Separator` com "ou continue com e-mail" e o formulário (`Label` + `Input`, botão principal de largura total); `CardFooter` com os links "Esqueceu a senha?" e "Criar conta" e a frase de consentimento com links para `/terms` e `/privacy` (pedida na #132 e ausente hoje no Login).
- O passo de 2FA usa o mesmo cartão (título "Verificação em duas etapas").
- `OAuthButtons` ganha a prop opcional `layout` (`"row"` padrão, igual ao de hoje, usado pelo Cadastro; `"stacked"` para o Login). `AuthShell` ganha `hideBrand` (padrão `false`) para o Login não mostrar a marca duas vezes. `CardTitle` ganha a prop opcional `as` (padrão `h3`) para poder ser o `h1`.
- Só tokens semânticos (`bg-card`, `text-muted-foreground`, `border-border`, ...): sem cor literal, gradiente, neon ou animação decorativa; claro e escuro.
- **Não muda**: validação (zod + react-hook-form), fluxo de 2FA, redirecionamento pós-login (no `AuthProvider`), tratamento de erro da API e mensagens, `role="alert"`, estado de envio, foco no primeiro campo inválido, `autocomplete`, mostrar/ocultar senha, "Lembrar-me", links `/register` e `/forgot-password`, os três provedores OAuth existentes.
- Fora de escopo: Cadastro, Esqueci a senha e Redefinir senha (continuam com seus layouts e com o `AuthVisualPanel` onde já o usam); `AuthVisualPanel` não é removido do repositório; i18n do formulário de Login (texto fixo em português hoje, #150); regras de senha ou respostas do backend.

Referência: `Refs #132` (não fecha a issue: o critério de "painel direito" do mockup deixa de valer por decisão do dono).

## Capabilities

### New Capabilities
- `frontend-login-minimalista`: layout minimalista (cartão shadcn centralizado) da página de Login, com requisitos de acessibilidade e de comportamento preservado.

### Modified Capabilities
Nenhuma.

## Impact

- `packages/frontend/src/components/auth/{login-form,auth-shell,oauth-buttons}.tsx` e `components/ui/card.tsx` (prop `as`), com testes ao lado (`login-form.test.tsx`, `auth-shell.test.tsx`, `oauth-buttons.test.tsx` novo).
- Sem chave nova em `messages/*.json` (o Login segue com texto fixo em pt; `Nav.brand` e `Nav.skipToContent` já existem nos 7 idiomas). Sem migração, sem env, sem endpoint novo.
