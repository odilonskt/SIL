## ADDED Requirements

### Requirement: Login é um cartão centralizado e minimalista
A página `/login` SHALL renderizar, em uma única tela, a marca SIL discreta acima de um `Card` shadcn de largura máxima 24rem centralizado sobre `bg-background`, sem painel visual lateral, sem ilustração e sem texto de marketing. O cartão SHALL ter `CardHeader` com o título "Entrar" (o único `h1` da página) e descrição curta, `CardContent` com o formulário e `CardFooter` com os links "Esqueceu a senha?" (`/forgot-password`) e "Criar conta" (`/register`). A decisão substitui o mockup da issue #132 por pedido do dono do produto.

#### Scenario: Estrutura do cartão
- **WHEN** `/login` é renderizado
- **THEN** existe um `h1` "Entrar" e nenhum outro `h1`, os campos "Email" e "Senha" têm `label` associado, e os links "Esqueceu a senha?" e "Criar conta" apontam para `/forgot-password` e `/register`

#### Scenario: Sem painel nem marketing
- **WHEN** `/login` é renderizado em qualquer largura
- **THEN** não há o painel `AuthVisualPanel`, nenhum gráfico, número, depoimento ou texto promocional

#### Scenario: Marca e landmark
- **WHEN** `/login` é renderizado
- **THEN** há um único `main` (`#conteudo-principal`), o skip link continua sendo o primeiro focalizável e existe um só link para a Home com o nome da marca

### Requirement: Login social e separador
O Login SHALL mostrar os provedores OAuth que já existem hoje (Google, Microsoft, Meta) como botões `outline` empilhados de largura total, antes de um `Separator` com o texto "ou continue com e-mail" e do formulário. Os botões SHALL continuar sendo links para `getOAuthUrl(provider)` e ficar desabilitados enquanto o envio está em andamento. O Cadastro SHALL continuar com `OAuthButtons` em grade de 3 colunas.

#### Scenario: Botões sociais
- **WHEN** `/login` é renderizado
- **THEN** há um link para cada um dos três provedores, com nome visível "Continuar com <provedor>", em coluna única, seguido do separador "ou continue com e-mail"

#### Scenario: Cadastro inalterado
- **WHEN** `/register` é renderizado
- **THEN** `OAuthButtons` usa a grade de 3 colunas anterior e o `AuthVisualPanel` continua presente

### Requirement: Comportamento do login preservado
A troca de apresentação SHALL NOT alterar a validação (e-mail válido, senha obrigatória), o passo de 2FA, o redirecionamento pós-login, as mensagens de erro da API em `role="alert"`, o estado de envio, o foco no primeiro campo inválido, os `autocomplete` (`email`, `current-password`, `one-time-code`), o botão Mostrar/Ocultar senha com `aria-pressed` nem o "Lembrar-me".

#### Scenario: Credenciais inválidas
- **WHEN** a API responde 401 ao enviar o formulário
- **THEN** um `role="alert"` mostra "Credenciais inválidas", o e-mail é preservado e a senha é limpa

#### Scenario: Enviando
- **WHEN** o login está em andamento
- **THEN** o botão principal fica desabilitado com o texto "Entrando...", os campos e os botões sociais ficam desabilitados

#### Scenario: Campo inválido
- **WHEN** o e-mail é inválido e o formulário é enviado
- **THEN** o campo tem `aria-invalid="true"`, `aria-describedby` para a mensagem e recebe o foco, e `login` não é chamado

#### Scenario: 2FA
- **WHEN** `login` retorna `requires2FA`
- **THEN** o mesmo cartão mostra o título "Verificação em duas etapas" (único `h1`), o campo com `autocomplete="one-time-code"` e `inputmode="numeric"` e o botão "Voltar para o login"

### Requirement: Tokens semânticos, temas e acessibilidade
O Login SHALL usar apenas tokens semânticos do Tailwind (sem cor literal, gradiente, neon ou animação decorativa), funcionar nos temas claro e escuro, ter foco visível, alvos de toque de 44 px (`pointer-coarse`), não gerar rolagem horizontal a 360 px e respeitar RTL (`ar`) com propriedades lógicas (`start`/`end`, `ps`/`pe`).

#### Scenario: Sem cor literal
- **WHEN** o código do `login-form.tsx` é inspecionado
- **THEN** não contém classes de cor literais (`bg-gray-*`, `text-white`, `#hex`, gradientes) nem `animate-*`/`slide-in-*` decorativos, exceto o spinner de carregamento do botão

#### Scenario: Consentimento
- **WHEN** `/login` é renderizado
- **THEN** a frase de consentimento tem links para `/terms` e `/privacy`
