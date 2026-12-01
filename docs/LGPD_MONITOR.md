# LGPD do monitor de ofertas

> **Rascunho técnico para revisão de advogado. Não é parecer jurídico.** O monitor lê mensagens de grupos de WhatsApp,
> que contêm dados de terceiros que não participaram do cadastro no SIL. Este documento descreve o que o sistema faz e
> não faz com esses dados, e prepara o registro de finalidade e o teste de balanceamento. Junto com a seção 13 de
> `/terms` (`packages/frontend/src/app/terms/page.tsx`), precisa de revisão antes de a leitura de grupos ir ao ar.
> Código: `packages/backend/src/modules/offer-monitor/`. Operação: [MIGRACAO_MONITOR.md](MIGRACAO_MONITOR.md).

## 1. Papéis

| Papel | Quem |
|---|---|
| Controlador | o **usuário do SIL** que cria o monitor sobre os grupos dele (decide finalidade e meios) |
| Operador | o **SIL**, que executa o tratamento por conta do usuário. Desde 2026-11-27 não há subprocessador de transporte: a sessão do WhatsApp (Baileys) roda no backend do SIL, sem terceiro entre o WhatsApp e o SIL |
| Titulares | as **pessoas que escrevem** nos grupos monitorados |

> Questão para o advogado: o SIL pode também ser controlador conjunto, por definir os meios (limites, retenção)? Isso
> muda quem responde às solicitações dos titulares.

## 2. Finalidade

Identificar **links de oferta** publicados num grupo que o usuário já integra, para republicá-los (com o link de
afiliado do próprio usuário) nos grupos dele. **Não** é perfilar pessoas, medir engajamento de membros nem arquivar conversas.

## 3. Dados tratados e não tratados

| Dado | Tratado? | Onde |
|---|---|---|
| URL de produto/loja extraída da mensagem | **sim** | `MonitorOffer.url` (30 dias) |
| Hash da URL normalizada (`sha256`) | **sim** | `MonitorOffer.dedupeHash` (30 dias) |
| Id do grupo de origem (cadastrado pelo usuário) | sim | `OfferMonitorSource.groupId` |
| **Texto da mensagem** | **não** | só lido em memória para achar URLs; nunca gravado, logado, enfileirado nem devolvido |
| **Nome, telefone e LID de quem escreveu** | **não** | chegam no evento `messages.upsert` do Baileys; **descartados em memória** no adaptador, que só repassa texto, grupo e horário (sem campo para o autor) |
| **Nome do grupo** | **não** | idem |
| Mensagens de outros grupos e conversas individuais | **não** | descartadas **antes** de qualquer gravação |
| Mensagens enviadas por nós | **não** | descartadas (`fromMe`), o que também evita laço |
| Dado pessoal sensível (art. 5º, II) | **não** | o texto não é interpretado; só URLs são extraídas |

Isso é garantido por teste (`baileys-group-message.source.spec.ts`, em que o autor nunca é repassado;
`group-message-intake.service.spec.ts`, em que só a URL e o hash são gravados) e por mutação manual. Os testes usam o Baileys simulado: o comportamento com
um número real ainda precisa de teste manual ([MIGRACAO_MONITOR.md](MIGRACAO_MONITOR.md), seção 4).

Um **link** pode, por si só, identificar um produto e, indiretamente, um interesse; o risco é baixo, mas é por isso que o
registro é curto e restrito à URL.

## 4. Base legal proposta

**Legítimo interesse** do controlador (art. 7º, IX), com o teste de balanceamento da seção 5. **Não** se usa consentimento
dos membros do grupo (inviável) e **não** se aplica a dados sensíveis (o legítimo interesse não os cobre, e por isso o
sistema não os trata). A ANPD recomenda formalizar a análise (guia de legítimo interesse, 2024).

## 5. Teste de balanceamento (a ser revisado)

| Pergunta | Resposta atual |
|---|---|
| **Finalidade legítima e concreta?** | Sim: republicar ofertas de loja num grupo próprio, atividade comercial lícita de afiliado |
| **Necessidade (minimização, art. 6º, III)?** | Só a URL é necessária. O sistema descarta tudo o mais e **não** grava texto, autor ou telefone |
| **Alternativa menos intrusiva?** | Sim, e preferida: busca oficial de ofertas pela API da loja (sem ler mensagens de pessoas). Está documentada como migração (MIGRACAO_MONITOR.md, seção 7) |
| **Expectativa razoável do titular?** | Discutível: quem posta num grupo de ofertas espera que o link circule, mas não necessariamente que um bot o leia. **Ponto central para o advogado** |
| **Impacto sobre o titular?** | Baixo: não há perfilamento, decisão automatizada sobre a pessoa nem divulgação do que ela escreveu (só o link do produto, com o afiliado do usuário) |
| **Salvaguardas?** | Leitura passiva e só do grupo informado; retenção de 30 dias; exclusão em cascata; sem texto/nome/telefone; opt-in com termo de risco; limites de taxa; auditoria de ações |

## 6. Medidas técnicas e organizacionais

- **Minimização na origem**: o evento do Baileys é reduzido a texto, id do grupo e horário em uma função pura, e só
  para grupos com monitor ativo; os demais campos (autor, nome, telefone, LID) não têm onde ser guardados.
- **Passivo**: o monitor nunca envia, responde, reage nem entra em grupo de origem.
- **Liga só com opt-in**: o ouvinte só roda enquanto o usuário tem monitor de grupo ativo, aceitou o termo de risco e a
  sessão está conectada; desliga ao pausar ou apagar o último monitor de grupo.
- **Sem endpoint público**: não há mais webhook de entrada, então não há URL para forjar, segredo de assinatura nem
  replay a tratar. A sessão do WhatsApp fica cifrada no Redis (`wa:auth:{userId}`, `CredentialCryptoService`).
- **Deduplicação** de ofertas por hash da URL.
- **Retenção**: `MONITOR_OFFER_RETENTION_DAYS` (padrão 30), job diário `offer-monitor-purge`.
- **Exclusão**: apagar a conta apaga monitores e fila (`ON DELETE CASCADE`, testado em banco real).
- **Escopo**: toda consulta é por dono; monitor ou fonte de outro usuário responde 404.
- **Limites**: taxa de ingestão por grupo e por usuário, bloqueio temporário por abuso, teto por plano.
- **Auditoria** das ações (`AuditLog`), sem URL, segredo ou texto de terceiros no registro.
- **Logs**: só ids e nomes de erro; nunca URL, texto, nome ou telefone.

## 7. Direitos dos titulares

O SIL **não guarda dado que identifique** quem escreveu (nome, telefone, LID), então uma solicitação de acesso, correção
ou exclusão por um membro do grupo não encontra registro dele. A URL que ele postou pode ser removida a pedido do
usuário (apagar o monitor) ou expira em 30 dias. O canal de contato e o encarregado (DPO) são os do SIL
(`/terms` e `/privacy`).

## 8. Riscos e pendências

1. **Termos do WhatsApp**: o canal por QR Code (Baileys, WhatsApp Web) não é a API oficial; o número do usuário pode ser banido (ver
   [ZAPI_WHATSAPP_GRUPOS.md](ZAPI_WHATSAPP_GRUPOS.md)). O aviso e o termo de risco são obrigatórios antes de ativar a leitura de grupo.
2. **Termos das lojas** para o scanner: o scanner só lê listagens, respeita `robots.txt` e para ao primeiro bloqueio, mas
   os termos de cada site não foram revisados.
3. **Revisão jurídica** deste documento, do teste de balanceamento e da seção 13 de `/terms`.
4. **RIPD** (relatório de impacto, art. 38): avaliar com o advogado se é exigível para este tratamento.
5. **Transferência internacional**: as mensagens agora são lidas na infraestrutura do SIL (sem o Omni Z-API). Confirmar
   com o advogado a localização do servidor e se o provedor de hospedagem exige cláusula própria. A tabela
   `OfferMonitorWebhook` (só guardava o segredo de assinatura, cifrado) sai do banco na migration `20261127230000_drop_offer_monitor_webhook`.

## 9. Fontes consultadas (2026-11-18)

- ANPD, orientação sobre legítimo interesse (fev/2024) e alerta sobre raspagem de dados pessoais (resumos de terceiros;
  consultar o texto oficial em gov.br/anpd).
- LGPD, arts. 5º, 6º (III, necessidade), 7º (IX), 37 e 38.
