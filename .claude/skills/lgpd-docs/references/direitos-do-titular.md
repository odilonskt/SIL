# Direitos do titular, prazos e canal

`L` = https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm (lido em 2026-11-30).
Não é parecer jurídico. Prazo aplicável ao SIL e papel (controlador ou operador): **confirmar com advogado**.

## Art. 18: o que o titular pode pedir, a qualquer momento
I confirmação do tratamento; II acesso; III correção de dado incompleto, inexato ou desatualizado; IV anonimização,
bloqueio ou eliminação de dado desnecessário, excessivo ou tratado em desconformidade; V portabilidade a outro
fornecedor, conforme regulamento da ANPD; VI eliminação do dado tratado com consentimento, salvo art. 16; VII informação
sobre com quem os dados foram compartilhados; VIII informação sobre a opção de não consentir e suas consequências;
IX revogação do consentimento.
- §1: o titular pode peticionar à ANPD contra o controlador. §3: pedido expresso do titular ou do representante.
- §4: se não puder atender de imediato, o controlador responde que não é o agente (e indica quem é, se souber) ou
  informa as razões de fato ou de direito. §5: atendimento **sem custo**, nos prazos e termos do regulamento.
- §6: avisar de imediato os agentes com quem compartilhou sobre correção, eliminação, anonimização ou bloqueio.
- §7: portabilidade não inclui dado já anonimizado. Ver também art. 19 §3: cópia eletrônica completa em formato que
  permita reutilização, quando o tratamento é por consentimento ou contrato.
- A ANPD lista ainda revisão de decisão automatizada (art. 20) como direito, na página dos direitos.

## Prazos (o que é fato)
- Art. 19, I: confirmação e acesso em formato simplificado, **imediatamente**. Art. 19, II: declaração completa
  (origem, existência de registro, critérios, finalidade) em **até 15 dias** do requerimento. §4: a ANPD pode fixar
  prazo diferente por setor.
- Os demais prazos do art. 18 (correção, eliminação, portabilidade): a página da ANPD diz que "serão estabelecidos em
  regulamento pela ANPD". Em 2026-11-30 não achei resolução definitiva; "Direitos dos titulares" está na agenda
  regulatória 2025-2026 (fase 1 no balanço do 2º semestre de 2025) e há minuta de tomada de subsídios 04/2026 citando
  os arts. 9, 18, 19 e 20. Minuta não é norma.
- Pequeno porte: prazo **em dobro** para atender o titular (art. 18 §§3 e 5), a declaração completa (art. 19, II) e a
  comunicação de incidente; a declaração simplificada continua em até 15 dias (Res. CD/ANPD 2/2022, arts. 14 e 15).
  Sem prazo em dobro quando há risco à integridade física ou moral do titular ou à segurança nacional (redação original
  do art. 14, II). Conferir se o SIL é pequeno porte (art. 3) e se faz tratamento de alto risco (art. 4).
- Cláusulas-padrão de transferência internacional pedem resposta ao titular em 15 dias (Res. 19/2024, cláusula 15.3).

## Canal e encarregado
- Controlador indica encarregado e divulga identidade e contato, de preferência no site (art. 41, §§1 e 2). Atribuições:
  receber reclamações e comunicações dos titulares, receber comunicações da ANPD, orientar a equipe.
- Res. CD/ANPD 18/2024 (regulamento do encarregado, 16/07/2024; só vi resumo de busca): pessoa natural ou jurídica,
  interna ou externa; indicação por ato formal escrito; autonomia técnica; não responde pela conformidade do controlador.
- Pequeno porte não é obrigado a indicar encarregado, mas mantém canal de comunicação com o titular (Res. 2/2022, art. 11).

## No SIL (fato do código, 2026-11-30)
- **Acesso e exportação:** não há rota de exportar dados do titular. Só `GET /auth/me` (perfil) e `payments/me/history`.
- **Correção:** `PUT /auth/profile` e `PATCH /users/:id` (admin) existem.
- **Eliminar conta:** não há rota. Sem exclusão, o pedido de eliminação (art. 18, VI) só se atende à mão, no banco.
  As relações do schema têm `onDelete: Cascade` (56), então apagar o `User` leva os dados filhos; falta validar o que
  precisa ser retido por obrigação legal (cobrança, `AuditLog`) antes de cascatear.
- **Revogar consentimento:** o termo de risco do WhatsApp (`ZapiConsent`) só aceita; não há rota para revogar.
- **Canal:** `/privacy` cita o art. 18, mas o contato é `[e-mail de contato a definir]`. Sem encarregado publicado.
- Titulares de terceiros (membros de grupos monitorados): o SIL não guarda nome, telefone nem texto (`docs/LGPD_MONITOR.md`, seção 7).

## URLs lidas
- ANPD, direitos dos titulares: https://www.gov.br/anpd/pt-br/assuntos/titular-de-dados-1/direito-dos-titulares
- ANPD, titular de dados: https://www.gov.br/anpd/pt-br/assuntos/titular-de-dados-1
- Res. CD/ANPD 2/2022: https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022
- Agenda regulatória (achada por busca, não aberta): https://www.gov.br/anpd/pt-br/assuntos/regulacao/agenda-regulatoria-1
- Guia de agentes de tratamento e encarregado v2.0 (26/04/2022): https://www.gov.br/anpd/pt-br/assuntos/noticias/nova-versao-do-guia-dos-agentes-de-tratamento
- Res. 18/2024, resumo de busca (cópias oficiais não abertas): https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-lanca-guia-sobre-atuacao-do-encarregado

## Não verificado
- Se o regulamento de direitos dos titulares já saiu depois da agenda 2025-2026.
- Texto literal da Res. 18/2024 e do art. 20 (decisão automatizada).
- Formato mínimo de portabilidade: a ANPD ainda não regulamentou, até onde li (art. 18, V).
