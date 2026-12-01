---
name: lgpd-docs
description: Reúne fatos da LGPD (Lei 13.709/2018, planalto.gov.br) e da regulamentação da ANPD (gov.br/anpd) aplicados ao SIL - bases legais e consentimento, dados sensíveis, direitos do titular e prazos, retenção e eliminação, registro de operações, RIPD, encarregado, incidente (3 dias úteis) e transferência internacional. Usar ao criar campo com dado pessoal, endpoint de exportar ou apagar dados, aceite de termos, retenção, tela de privacidade, incidente de segurança ou integração com provedor no exterior. Não é parecer jurídico; segurança e cifra ficam em nestjs-seguranca-solid.
---

# lgpd-docs (LGPD e ANPD, só de fonte oficial; lido em 2026-11-30)

Não é parecer jurídico: cada ponto traz artigo e fonte. Onde a decisão é de negócio, **confirmar com advogado**.
Base das URLs: `L` = https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm (texto compilado,
com as alterações das Leis 13.853/2019 e 15.352/2026; não substitui o DOU) e `A` = https://www.gov.br/anpd/pt-br .
O WebFetch devolve resumo de modelo, não o texto bruto: confirme no DOU antes de citar artigo em documento jurídico.
Leia só a referência da tarefa. Cada arquivo traz URL da fonte e uma linha "Não verificado".

| Tarefa | Referência |
|---|---|
| Base legal de um tratamento, consentimento, termo de aceite, dado sensível, criança | references/bases-consentimento-sensiveis.md |
| Exportar, corrigir, apagar dados do titular; prazos de resposta; portabilidade; canal e encarregado | references/direitos-do-titular.md |
| Incidente de segurança, prazo de comunicação, conteúdo, registro; sanções | references/incidentes-e-prazos.md |
| Retenção, eliminação, anonimização, registro de operações, RIPD, transferência internacional | references/retencao-eliminacao-registro.md |

## 10 pontos

1. Todo tratamento precisa de uma hipótese do art. 7º (10 incisos); dado sensível, do art. 11. Sem hipótese, sem tratamento. `L` arts. 7 e 11
2. Princípios que valem para todo campo novo: finalidade, necessidade (mínimo), qualidade, transparência, segurança, prevenção e prestação de contas. `L` art. 6
3. Consentimento: por escrito em cláusula destacada ou outro meio que prove a vontade; finalidade determinada (genérico é nulo); o ônus da prova é do controlador; revogável de graça a qualquer momento. `L` art. 8 e 9 §1
4. O titular tem direito a informação clara sobre finalidade, duração, controlador, contato, compartilhamento e direitos; mudança de finalidade exige aviso. `L` art. 9
5. Direitos: confirmação, acesso, correção, anonimização/bloqueio/eliminação, portabilidade, eliminação de dado por consentimento, informação de compartilhamento, revogação. Gratuito. `L` art. 18
6. Prazo: a lei fixa 15 dias só para a declaração completa de acesso (art. 19, II); os demais prazos a ANPD ainda não regulamentou (tema na agenda 2025-2026). Pequeno porte tem prazo em dobro (Res. CD/ANPD 2/2022, art. 14). `L` art. 18 §5 e 19; `A`/assuntos/titular-de-dados-1/direito-dos-titulares
7. Fim do tratamento = eliminar, salvo guarda por obrigação legal, pesquisa anonimizada, transferência lícita a terceiro ou uso exclusivo do controlador anonimizado. `L` art. 16
8. Controlador e operador mantêm registro das operações (art. 37); o RIPD (art. 38) a ANPD pode exigir, e é obrigatório no legítimo interesse (art. 10 §3). Pequeno porte pode usar registro simplificado (Res. 2/2022, art. 9). `A`/canais_atendimento/agente-de-tratamento/relatorio-de-impacto-a-protecao-de-dados-pessoais-ripd
9. Encarregado: o controlador indica e divulga identidade e contato (art. 41); pequeno porte fica dispensado, mas mantém canal com o titular (Res. 2/2022, art. 11). Incidente com risco ou dano relevante: comunicar ANPD e titular em **3 dias úteis** (art. 48; Res. CD/ANPD 15/2024, art. 6). `A`/assuntos/incidente-de-seguranca
10. Transferência internacional só nas hipóteses do art. 33; com cláusulas contratuais, valem as cláusulas-padrão do Anexo II da Res. CD/ANPD 19/2024 sem alteração (prazo de adequação de 12 meses da publicação de 23/08/2024, já vencido). `L` art. 33; `A`/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024

## No SIL (conferido em `packages/backend` e `packages/frontend`, 2026-11-30)
- **Retenção por prazo:** existe. `modules/data-retention/` roda um job diário (`data-retention-daily`): anula `ip` e `userAgent`
  de `ProductViewLog` e `AffiliateLinkClick` após `ANALYTICS_LOG_RETENTION_DAYS` (90 por padrão; anonimiza, não apaga),
  apaga `StatusSubscriber` não confirmado há 7 dias e `Session` expirada. O monitor de ofertas tem retenção própria
  (`MONITOR_OFFER_RETENTION_DAYS`, 30 dias, job `offer-monitor-purge`; `docs/LGPD_MONITOR.md`).
- **Registrar aceite de termos:** parcial. `LegalDocument` guarda só a versão atual dos termos; `legal.service.ts` incrementa a
  versão, grava `AuditLog` e avisa por e-mail as contas ativas. O único aceite por usuário gravado é `ZapiConsent` (termo de
  risco do WhatsApp, com `termsVersion` e `acceptedAt`). O cadastro tem a caixa de aceite no frontend, mas o módulo `auth`
  do backend não grava aceite de termos nem de privacidade.
- **Exportar dados do titular:** não existe (sem rota de exportação em controller algum).
- **Eliminar conta:** não existe rota. `auth.controller.ts` só tem `DELETE profile/avatar`; `users.controller.ts` só tem
  `GET` e `PATCH :id`. O schema tem 56 relações `onDelete: Cascade`, então apagar o `User` por fora (banco) leva os filhos, e
  só o monitor de ofertas tem teste disso em banco real.
- **Política de privacidade:** `packages/frontend/src/app/privacy/page.tsx` existe, cita o art. 18 e o contato é um placeholder
  (`[e-mail de contato a definir]`): sem encarregado nem canal real publicados.
- **Dados sensíveis cifrados:** regra e técnica em `.claude/skills/nestjs-seguranca-solid/references/criptografia-dados-sensiveis.md`
  (aponte para lá, não duplique aqui).
- **Monitor de grupos:** análise própria em `docs/LGPD_MONITOR.md` (legítimo interesse, rascunho para advogado).

## Não verificado
- O texto bruto das Resoluções 2/2022, 15/2024, 18/2024 e 19/2024: li resumos de modelo e trechos de busca; o DOU não abriu.
- Limites de receita do pequeno porte (art. 3 da Res. 2/2022 remete à LC 123/2006 e à LC 182/2021) e se o SIL se enquadra.
- Se a ANPD já publicou o regulamento de direitos dos titulares (agenda 2025-2026, fase 1 no balanço do 2º semestre de 2025).
- Guia final de anonimização e pseudonimização: só achei o estudo preliminar (consulta de jan-fev/2024).
- Divergência: nenhuma entre duas fontes oficiais foi encontrada.

Decisões que são do negócio, **confirmar com advogado**: base legal de cada tratamento, enquadramento como pequeno porte,
papel do SIL (controlador ou operador), prazo de guarda por obrigação legal, necessidade de RIPD e encarregado, localização
dos servidores e dos provedores (transferência internacional) e o texto de termos e privacidade.
