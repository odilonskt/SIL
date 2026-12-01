# Incidentes de segurança, prazos e sanções

`L` = https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm (lido em 2026-11-30).
Não é parecer jurídico. Decidir se um incidente é "relevante" e comunicar: **confirmar com advogado** (e com o encarregado).

## Lei
- Art. 46: medidas de segurança técnicas e administrativas desde a concepção do produto até a execução; a ANPD pode
  fixar padrões mínimos, em especial para dado sensível. Art. 47: o dever de segurança continua após o término do tratamento.
  Art. 49: os sistemas devem ser estruturados para atender aos requisitos de segurança e aos princípios.
- Art. 48: o controlador comunica à ANPD **e** ao titular o incidente que possa acarretar risco ou dano relevante.
  §1: "prazo razoável, conforme definido pela autoridade nacional" (a lei não fixa dias). Conteúdo mínimo: natureza dos
  dados, titulares envolvidos, medidas técnicas e de segurança, riscos, motivos da demora, medidas de mitigação.
  §2: a ANPD pode mandar divulgar o fato e reverter ou mitigar. §3: dado ininteligível a terceiros (cifrado) conta na
  avaliação de gravidade. Isso é um argumento a favor de cifrar em repouso.

## Prazo fixado pela ANPD
- Resolução CD/ANPD nº 15, de 24 de abril de 2024 (Regulamento de Comunicação de Incidente de Segurança), confirmada na
  página oficial da ANPD: comunicar a ANPD e os titulares em **3 dias úteis**, salvo prazo previsto em legislação
  específica. Sem todas as informações, vale comunicação preliminar e complementar em até 20 dias úteis, por petição
  intercorrente no mesmo processo.
- Contagem: a partir do conhecimento, pelo controlador, de que o incidente afetou dado pessoal (art. 6, via busca).
- Risco relevante (art. 5, via busca): afeta significativamente interesses e direitos fundamentais **e** envolve ao menos um
  de: dado sensível; criança, adolescente ou idoso; dado financeiro; dado de autenticação em sistema; dado sob sigilo;
  larga escala (número de titulares, volume, duração, frequência, extensão geográfica).
- Canal: formulário eletrônico, anexado como documento principal no SEI!ANPD (página oficial dá os links). Dúvidas:
  incidentes@anpd.gov.br (informado na página oficial).
- Ao titular (art. 9, página oficial): linguagem simples; dados afetados, medidas de segurança, riscos e impactos, data
  em que soube, medidas de mitigação, contato, e motivo se atrasou.
- Registro: o controlador mantém o registro de **todo** incidente, mesmo o não comunicado (art. 10, via busca). Um
  protocolo da PGFN fala em guarda mínima de 5 anos; o número exato do regulamento não foi confirmado.
- Pequeno porte tem prazo em dobro para comunicar, com a redação alterada pela Res. 15/2024 (Res. 2/2022, art. 14, II).
- Cláusulas-padrão de transferência internacional repetem 3 dias úteis (Res. 19/2024, cláusula 16.1).

## Sanções (art. 52 a 54)
Advertência; multa simples de até 2% do faturamento da pessoa jurídica no Brasil no último exercício, limitada a
R$ 50.000.000,00 por infração; multa diária; publicização da infração; bloqueio ou eliminação dos dados; suspensão
parcial do banco de dados ou da atividade por até 6 meses (prorrogável); proibição parcial ou total das atividades. As
suspensões e a proibição só depois de ao menos uma sanção anterior no mesmo caso (§6). Art. 53: a metodologia de
cálculo é regulamento da ANPD, com consulta pública (não li o regulamento de dosimetria). Art. 54: a multa diária
considera a gravidade e a extensão do dano.

## No SIL (fato do código/docs, 2026-11-30)
- Sem rotina, rota ou documento de resposta a incidente no código que eu tenha encontrado; a `/privacy` só diz que
  comunicará "conforme exigido por lei". Faltam: quem decide, o formulário pronto e o registro de incidentes (5 anos?).
- Há `AuditLog` (ações de usuário e admin) e logs sem dado pessoal (`docs/LGPD_MONITOR.md`, seção 6): ajudam a reconstruir o fato.
- Cifra em repouso de segredos e dados sensíveis: `.claude/skills/nestjs-seguranca-solid/references/criptografia-dados-sensiveis.md`.

## URLs lidas
- ANPD, incidente de segurança (prazo, resolução, formulário): https://www.gov.br/anpd/pt-br/assuntos/incidente-de-seguranca
- Res. 15/2024, no DOU (a abertura falhou; conteúdo dos arts. 5, 6 e 10 veio de busca e de cópias em órgãos públicos):
  https://www.in.gov.br/en/web/dou/-/resolucao-cd/anpd-n-15-de-24-de-abril-de-2024-556243024
- Página ANPD de comunicação de incidente (achada por busca): https://www.gov.br/anpd/pt-br/canais_atendimento/agente-de-tratamento/comunicado-de-incidente-de-seguranca-cis
- `L` arts. 46 a 49 e 52 a 54.

## Não verificado
- Texto literal da Res. 15/2024 (arts. 5, 6, 10) e o prazo de guarda do registro.
- Regulamento de dosimetria das multas (art. 53).
- Se algum prazo setorial mais curto (contrato com cliente, Stripe, provedores) se aplica ao SIL.
