## Contexto: o que já existe, a lacuna e o que a regra bloqueia

| Candidata | Situação | Onde |
|---|---|---|
| FAQ acordeão acessível | Existe com 6 perguntas (`faq-section.tsx`, `ui/accordion.tsx`) | lacuna: 10 perguntas |
| Problema/solução | Não existe | lacuna (esta change) |
| Vídeo demo | Não existe; sem asset próprio | fora (só com vídeo nosso) |
| Rodapé de confiança | Existe `site-footer.tsx`; links mortos na #147 | #147 |
| Planos públicos, comparativo, CTA | Planejado em #149 (rota de preços); landing tem só CTA (decisão B) | #149 + matriz (lacuna) |
| Selo "mais vendido" | Sem dado de vendas | só "Recomendado" |
| Menu agrupado | Menu plano de 9 itens, textos fixos | lacuna |
| Tema e idioma no shell | Componentes existem na home | lacuna: reusar no shell |
| Banner push | Backend em #192; sem frontend | lacuna (frontend) |
| Modo automático | Existe (`CampaignApprovalMode`), sem gate por plano | lacuna |
| Histórico de gerações | `AiGeneration` existe sem listagem | lacuna |
| Feed de promoções | #189, #156, #288/#289 | já tem issue |
| Cupons | #182 | já tem issue |
| Templates com marca | #194 (só name/body hoje) | já tem issue |
| Imagens de fundo | #193 | já tem issue |
| Afiliações | #196, #197 | já tem issue |
| Código de resgate | #191 (decisão do dono pendente) | já tem issue |
| Indicação | #178 (decisão do dono pendente) | já tem issue |
| Termos de busca por loja | #212 (palavra-chave por plano) | já tem issue |
| Monitor de grupos de WhatsApp | Sem API oficial; viola a regra do repositório | **bloqueado** |
| Publicar em grupos de WhatsApp | WhatsApp Business Cloud API não cobre grupos comuns; alternativa: modo assistido (#176) e Telegram (Bot API) | **bloqueado** |

## Decisões

- Gate do modo automático por coluna booleana em `Plan` (não tabela de recursos): segue o padrão de `apiEnabled` e aparece em `GET /payments/plans` sem código extra. Descartada a tabela `PlanFeature`: grande demais para um recurso.
- Histórico sem texto gerado: evita guardar conteúdo novo; só lista o que `AiGeneration` já registra.
- Rebaixamento de plano degrada para rascunho em vez de pausar ou apagar a campanha.
- `app-sidebar.tsx` é compartilhado com a #153: coordenar a ordem para não conflitar.

## Frases do concorrente proibidas (guarda de teste)

"70% das promoções expiram", "5h por dia", "preço de uma pizza" e variações. O teste procura essas expressões e padrões de número com "%" e "h" nos blocos novos.

## Risco

O valor padrão de `automaticModeEnabled` por plano é decisão do dono (sugestão: FREE `false`, pagos `true`); o seed aplica o escolhido.
