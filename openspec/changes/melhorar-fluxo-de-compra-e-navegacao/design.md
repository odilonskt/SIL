## Fluxo

| Etapa | Tela | Ação principal (uma) | Depois |
|---|---|---|---|
| Comparar | `/precos` | Escolher o plano recomendado | cadastro, ou assinatura se logado |
| Criar conta / entrar | `/register`, `/login` | Criar conta / Entrar | volta ao plano escolhido |
| Pagar | `/settings/billing?plan=` | Pagar com Mercado Pago | Mercado Pago |
| Confirmar | `/settings/billing?status=` | próximo passo (decisão 6) | primeiro uso |
| Primeiro uso | lojas → gerar link → divulgar | a do passo | painel |

## Decisões

1. **Nada de assistente em passos novo.** As telas existem; faltam a saída de cada uma. O primeiro uso reaproveita a
   lógica de `components/dashboard/getting-started.tsx`, que já sabe o passo pendente.
2. **Divulgação progressiva com o que já há:** `/settings/mcp` usa `Sheet`; lojas usam `Dialog`. Não criar um terceiro
   padrão. A criação de chave passa a acontecer dentro do painel do assistente, reaproveitando o formulário de
   `api-keys-section.tsx`.
3. Regras de `design-system-sil`: uma ação primária por tela, estados de carregando, vazio, erro e bloqueio, sem toast.
4. Planos e preços vêm do backend; o front não fixa valor.

## Risco

Outra sessão está implementando a primeira fatia de UI deste fluxo (grupo 1 das tarefas). O escopo dela não foi visto
ao escrever esta spec: conferir o PR antes de despachar o restante, para não duplicar.
