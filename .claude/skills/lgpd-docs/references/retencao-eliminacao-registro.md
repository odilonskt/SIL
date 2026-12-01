# Retenção, eliminação, registro de operações, RIPD e transferência internacional

`L` = https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm (lido em 2026-11-30).
Não é parecer jurídico. Prazos de guarda, necessidade de RIPD e localização dos servidores: **confirmar com advogado**.

## Término e eliminação (art. 16)
O dado é eliminado após o fim do tratamento, nos limites técnicos da atividade. Pode ser conservado para: I cumprimento
de obrigação legal ou regulatória; II estudo por órgão de pesquisa, anonimizado quando possível; III transferência a
terceiro, cumpridos os requisitos da lei; IV uso exclusivo do controlador, sem acesso de terceiro e **anonimizado**. O
art. 18, VI manda eliminar o dado tratado com consentimento, salvo art. 16.

## Anonimização e pseudonimização
- Anonimização (art. 5, XI): meios técnicos razoáveis e disponíveis no momento, pelos quais o dado perde a associação,
  direta ou indireta, a uma pessoa. Pseudonimização (art. 13, §4): perde a associação, salvo por informação adicional
  guardada à parte pelo controlador em ambiente seguro; **continua sendo dado pessoal**.
- ANPD: só achei o **estudo preliminar** de anonimização e pseudonimização (consulta de 30/01 a 28/02/2024), sem guia
  final confirmado. Consulta: https://www.gov.br/participamaisbrasil/consulta-a-sociedade-estudo-preliminar-anonimizacao-e-pseudonimizacao-para-protecao-de-dados
  O estudo trata a anonimização por etapas, com reavaliação do risco de reidentificação (resumo de busca, secundário).

## Registro das operações (art. 37)
Controlador e operador mantêm registro das operações de tratamento, especialmente as baseadas em interesse legítimo.
Pequeno porte pode fazer registro simplificado (Res. 2/2022, art. 9); a ANPD publicou modelo (ROPA para ATPP, Excel e
PDF), checklist e guia de segurança da informação para pequeno porte (publicado em 21/06/2024, alterado em 23/01/2025):
https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-orientativo-sobre-seguranca-da-informacao-para-agentes-de-tratamento-de-pequeno-porte

## RIPD (art. 38)
A ANPD pode exigir o relatório, inclusive para dado sensível. Conteúdo mínimo (§ único): tipos de dado coletados,
metodologia de coleta e de segurança da informação, análise do controlador sobre medidas, salvaguardas e mitigação de
risco. Segundo a página da ANPD: recomendado quando o tratamento puder gerar **alto risco**, de preferência antes de
começar; exigido nos casos da lei (art. 4 §3, art. 10 §3 no legítimo interesse, art. 32, art. 38) e quando a ANPD pedir;
não é enviado à ANPD como regra, só se ela requisitar. Revisar quando mudar o tratamento.
Alto risco (Res. 2/2022, art. 4): um critério geral (larga escala, ou afeta significativamente direitos) **e** um
específico (tecnologia emergente, vigilância, decisão automatizada, dado sensível ou de criança, adolescente, idoso).
Página: https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/relatorio-de-impacto-a-protecao-de-dados-pessoais-ripd

## Transferência internacional (art. 33 a 36)
- Art. 33: só nos casos listados (9 incisos): país ou organismo com grau de proteção adequado (I); garantias do
  controlador por cláusulas específicas, cláusulas-padrão, normas corporativas globais, selos e certificados (II);
  consentimento específico e em destaque (outro inciso); autorização da ANPD; proteção da vida; entre outros.
- Art. 34: a ANPD avalia o nível de proteção do país. Art. 35: a ANPD define o conteúdo das cláusulas-padrão. Art. 36:
  mudança nas garantias é comunicada à ANPD.
- **Res. CD/ANPD 19/2024 (23/08/2024)**: aprova o regulamento e o conteúdo das cláusulas-padrão (Anexo II). Toda
  transferência precisa de hipótese legal dos arts. 7 ou 11 **e** de mecanismo válido (art. 9), limitada ao mínimo
  necessário. Cláusulas-padrão: adotar o Anexo II **sem alteração** (art. 16), em contrato específico ou aditivo.
  Cláusulas específicas só com aprovação da ANPD e só quando as padrão não puderem ser usadas (art. 21 §1). Adequação de
  quem usava cláusulas: 12 meses da publicação (art. 2, § único), ou seja, em torno de 23/08/2025 (cálculo meu), já vencido.
  Retificação no DOU em 18/08/2025 corrigiu referências na cláusula 15.
- Páginas da ANPD (sem data) dizem que nenhuma cláusula-padrão equivalente de outro país nem cláusula específica foi
  reconhecida ou aprovada até então. Res. 19/2024: https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024
  Página de TID: https://www.gov.br/anpd/pt-br/assuntos/assuntos-internacionais/transferencia-internacional-de-dados

## No SIL (fato do código/docs, 2026-11-30)
- **Retenção por prazo (existe):** `packages/backend/src/modules/data-retention/` (service, processor, module; spec ao
  lado). Job diário `data-retention-daily` (BullMQ). `run()`: anula `ip` e `userAgent` de `ProductViewLog` e
  `AffiliateLinkClick` com mais de `ANALYTICS_LOG_RETENTION_DAYS` (padrão 90, de 1 a 3650 em `env.schema.ts`); apaga
  `StatusSubscriber` não confirmado há mais de 7 dias; apaga `Session` expirada. É anonimização, não eliminação, e roda
  de novo sem efeito. Monitor de ofertas: `MONITOR_OFFER_RETENTION_DAYS` (30), job `offer-monitor-purge`.
- **Não coberto pela retenção:** `AuditLog`, `User` e dados de cobrança não têm prazo nem rotina de eliminação no código.
  Quanto guardar de cobrança e de `AuditLog` é decisão de negócio e legal: **confirmar com advogado**.
- **Aceite de termos:** `legal/` guarda só a versão corrente (`LegalDocument`, `type: TERMS`, `version`); `POST
  /legal/terms/notify` (ADMIN) incrementa, grava `AuditLog` `TERMS_UPDATED_NOTIFIED` e enfileira e-mail às contas ativas.
  `GET /legal/terms` é público. Aceite individual gravado: só `ZapiConsent` (`userId`, `termsVersion`, `acceptedAt`, com
  `AuditLog` `ZAPI_CONSENT_ACCEPTED`). Aceite dos termos e da privacidade no cadastro: caixa no frontend, sem registro no backend.
- **Registro de operações (art. 37) e RIPD (art. 38):** não há documento de inventário de tratamentos; só
  `docs/LGPD_MONITOR.md` (monitor), que marca o RIPD como pendência de advogado. `docs/data-classification.md`, citado
  pela skill de criptografia, não existe em `docs/` (conferido).
- **Transferência internacional:** não há decisão registrada. Provedores citados no repo: AWS (ECS Fargate), Stripe, e-mail
  (SMTP) e o Google (login). Região da AWS e papel de cada provedor: **confirmar com advogado**; `docs/LGPD_MONITOR.md`
  (seção 8, item 5) já pede isso para o monitor.
- **Dados sensíveis:** técnica de cifra em `.claude/skills/nestjs-seguranca-solid/references/criptografia-dados-sensiveis.md`.

## Não verificado
- Texto literal dos arts. 5, 10, 13 e 32, e das cláusulas do Anexo II.
- A região real dos servidores e provedores.
- Lista dos 9 incisos do art. 33 além dos citados; qualquer reconhecimento de adequação posterior à data das páginas lidas.
- Guia final de anonimização da ANPD.
