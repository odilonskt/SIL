# LGPD: SEO, medição (GA4) e dados de uso

> **Rascunho técnico para revisão de advogado. Não é parecer jurídico.** Descreve o que o código faz. Base legal nova,
> prazo e texto ao titular são do dono. O chat está em `docs/LGPD_CHATBOT.md` e o monitor em `docs/LGPD_MONITOR.md`.

Controlador, CNPJ/CPF, endereço, encarregado (DPO) e e-mail de privacidade: **[a definir]** (também na `/privacy`).

## Registro das operações (ROPA)

| Atividade | Dados | Base legal (art. 7º) | Operador | Fora do Brasil | Retenção |
| --- | --- | --- | --- | --- | --- |
| Medição de uso no GA4 | IP e navegador (vistos pelo Google), endereço sem id nem token, eventos de `docs/GOOGLE_ANALYTICS.md` | consentimento (I) | Google | sim | 2 meses na propriedade (a política diz no máximo 14) |
| Escolha de cookies | decisão e data, no navegador da pessoa | cumprimento da lei (II) | — | — | até a pessoa apagar o navegador |
| Análise de telas (Clarity) | cliques e rolagem, texto mascarado | consentimento (I) | Microsoft | sim | 30 dias |
| Anúncios (Meta, Google Ads), se ativados | IP, navegador, evento, valor | consentimento próprio (I) | Meta, Google | sim | definida por eles |
| Cliques em links `/r/` antigos | IP, navegador | legítimo interesse (IX) | AWS | sim | IP e navegador apagados em 90 dias |
| Páginas e buscadores (SEO) | nenhum dado pessoal | — | — | — | — |
| Pedido do titular (chamado em Ajuda) | assunto, mensagem, datas, resposta | cumprimento da lei (II) | AWS | sim | **[a definir]** |

Não há registro no servidor de quem aceitou os cookies: a prova fica só no navegador. Guardar no servidor é coleta nova
e decisão do dono.

## Relatório de impacto (RIPD) simplificado: dados de comportamento

Alcance: GA4, Clarity e cliques `/r/`. Não há decisão automatizada sobre a pessoa, dado sensível nem venda de dados.

| Risco | O que reduz | Resta |
| --- | --- | --- |
| Dado pessoal ir ao Google por parâmetro | lista fechada de parâmetros no código, "@" descartado, teste | endereço de tela nova com segredo na query (revisar `SECRET_PATHS`) |
| Coleta automática da etiqueta (e-mail, telefone) | GA desligado até a opção ser desativada no painel | alguém religar no painel: conferir a cada mudança |
| Medir sem consentimento | nada carrega sem o "sim" a um aviso que cita o GA | — |
| Perfilamento ou cruzamento | sem `user_id`, sem Google Signals, relatórios agregados | acesso ao painel: dar o menor papel possível |
| Transferência internacional | termos de processamento do Google | hipótese do art. 33 **[a definir]** |

## Retenção que o sistema aplica sozinho

Job diário (`DataRetentionService`): IP e navegador de cliques e visualizações em 90 dias
(`ANALYTICS_LOG_RETENTION_DAYS`), conversas do assistente em 90 dias (`CHAT_RETENTION_DAYS`), sessões vencidas,
inscrições de status não confirmadas em 7 dias. Links do monitor de ofertas: 30 dias (`MONITOR_OFFER_RETENTION_DAYS`).

**Sem prazo automático, falta decidir:** auditoria, uso da API, chamados de suporte e registros fiscais de pagamento.

## Pedidos do titular

Canal: `/privacy` → "Fazer um pedido sobre os meus dados" abre um chamado em Ajuda com o assunto "LGPD: ...". Exige
conta; para quem não tem, falta o e-mail de privacidade **[a definir]**.

1. Responder em até **15 dias** a partir da data do chamado.
2. Confirmar a identidade pela própria conta; não pedir documento sem necessidade.
3. Atender (acesso, correção, exclusão, portabilidade, revogação) e registrar a resposta no chamado, que guarda as datas.
4. Excluir a conta apaga também os chamados: antes, anote data do pedido e da resposta fora do sistema, sem os dados.

Exportar e excluir conta ainda são manuais.

## Incidentes

1. Conter: revogar chaves e sessões, desligar a integração afetada.
2. Registrar o que houve, quando, quais dados e quantas pessoas.
3. Avaliar risco ou dano relevante ao titular.
4. Havendo, comunicar a ANPD e os titulares (art. 48) em **3 dias úteis** (Resolução CD/ANPD nº 15/2024; o advogado
   confirma). Responsável por comunicar: **[a definir]**.
5. Guardar o registro e corrigir a causa.

## Antes de cada PR

Use o checklist de `docs/SEO.md`. PR que coleta dado novo, cria evento no GA4 ou muda base legal atualiza este arquivo
e a tabela de eventos; o teste `ga.test.ts` cobra a tabela.
