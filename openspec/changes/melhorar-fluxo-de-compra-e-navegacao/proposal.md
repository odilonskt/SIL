## Why

O dono quer um caminho fácil da página de preços até o primeiro uso, e que cada tela leve à próxima.

## Estado atual

**Produção está atrás de `develop`.** O observado em `/precos` em 2026-12-31 (subtítulo "Valores e limites vêm direto
da nossa API.", tabela de 9 planos cortada, todos os botões verdes) é de `origin/main`. Em `develop` o commit
`6949d72d` (#1116) já trocou a tabela por cartões, com um só botão de destaque. **Levar `develop` para `main` é o que
entrega a página nova ao usuário**; nada aqui refaz esse trabalho.

Já funciona em `develop`: plano e ciclo seguem do preço para cadastro, login e Google (`lib/plan-tier.ts`); logado vai
direto à assinatura; retorno do Mercado Pago com confirmação automática e andamento.

Lacunas em `develop` (lidas no código):

1. `/precos` mostra só "…" enquanto os planos carregam (`pricing-matrix.tsx`).
2. Pagamento confirmado não diz o que fazer depois; no tempo esgotado pede para "atualizar" sem botão.
3. `SessionRequired` leva a `/login` sem voltar à página (perde `/settings/billing?plan=…`).
4. A tela de assinatura e a lista de planos têm texto fixo em português (tratado em
   `simplificar-linguagem-da-interface`).
5. `/coupons` é "Ainda não disponível" e a tela real é `/dashboard/coupons` (tratado em `permitir-cupons-do-usuario`).
6. Cartões de integração sem a frase de uma linha; a conexão de assistente manda a pessoa para outra tela criar a chave.

## What Changes

- Próximo passo claro em cada etapa da compra e nas telas vazias.
- Cartões de integração no padrão familiar: logo, nome, uma frase, situação e uma ação; chaves só depois do clique, em
  diálogo ou painel.
- Fora de escopo: preços, limites, nomes e quantidade de planos; checkout próprio (segue o Mercado Pago); renovação
  automática.

## Capabilities

### New Capabilities
- `purchase-flow`: do preço ao primeiro uso.
- `guided-navigation`: próxima ação em cada tela.
- `integration-cards`: cartões e configuração progressiva.

### Modified Capabilities
<!-- nenhuma -->

## Impact

`packages/frontend`: `components/pricing`, `components/settings` (assinatura, MCP, lojas), `components/auth`; 7
idiomas. Sem backend e sem migration.

## Decisões do dono

Preços e limites são seus; nada muda sem resposta. Valores do `prisma/seed.ts`:

1. Dois planos custam R$ 49,90: "Profissional" (com acesso à API) e "Start" de grupos (sem). É intencional?
2. "Pro" de grupos custa R$ 89,90 sem acesso à API. É intencional?
3. "Profissional" e "Pro" lado a lado confundem. Renomear algum?
4. São 9 planos em dois grupos ("Por recursos" e "Por grupos de WhatsApp"). Manter todos na página?
5. Quando levar `develop` para `main`?
6. Depois do pagamento, qual é o primeiro passo? (proposta: configurar o ID de afiliado; se já tiver, gerar o primeiro
   link.)
