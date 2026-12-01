# Bases legais, consentimento e dados sensíveis

`L` = https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm (lido em 2026-11-30).
Resumo de modelo sobre o texto compilado; não é parecer jurídico. Escolha da base legal: **confirmar com advogado**.

## Princípios (art. 6)
Finalidade, adequação, necessidade, livre acesso, qualidade dos dados, transparência, segurança, prevenção, não
discriminação, responsabilização e prestação de contas. Em campo novo: qual a finalidade, é o mínimo, quem acessa.

## Hipóteses do art. 7 (dado pessoal comum)
I consentimento; II obrigação legal ou regulatória; III políticas públicas (administração pública); IV pesquisa por
órgão de pesquisa; V execução de contrato ou procedimentos preliminares a pedido do titular; VI exercício regular de
direitos em processo; VII proteção da vida; VIII tutela da saúde (só profissionais e serviços de saúde, redação da Lei
13.853/2019); IX interesse legítimo do controlador ou de terceiro, salvo prevalência de direitos do titular; X proteção
do crédito. §4: dado tornado manifestamente público pelo titular dispensa consentimento, mas os princípios e direitos
seguem valendo (§6). §5: compartilhar dado consentido com outro controlador exige consentimento específico.

## Consentimento (art. 8 e 9)
- Escrito em cláusula destacada, ou outro meio que demonstre a vontade (§1). O ônus da prova é do controlador (§2).
- Vício de consentimento proíbe o tratamento (§3). Autorização genérica é nula; a finalidade é determinada (§4).
- Revogável a qualquer momento, por procedimento gratuito e facilitado; tratamentos anteriores ficam ratificados (§5).
- Mudança nas informações do art. 9, I, II, III ou V obriga aviso com destaque, e o titular pode revogar (§6).
- Art. 9: informação clara e ostensiva sobre finalidade, forma e duração, controlador, contato, compartilhamento,
  responsabilidades e direitos (art. 18). Consentimento fica nulo se a informação for enganosa, abusiva ou sem
  transparência (§1). Mudança de finalidade incompatível exige aviso (§2). Se o tratamento é condição do serviço, destacar (§3).
- Registro útil: quem aceitou, quando, qual versão do texto e de qual finalidade (a prova é do controlador).

## Interesse legítimo (art. 7, IX)
O art. 10 (não relido aqui) limita a finalidades concretas e exige o RIPD a pedido (§3, ver retencao-eliminacao-registro.md).
Guia da ANPD sobre legítimo interesse (achado por busca, não aberto):
https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia_legitimo_interesse.pdf
O legítimo interesse **não cobre dado sensível** (art. 11 não o lista).

## Dados sensíveis (art. 11)
- Definição no art. 5, II (origem racial ou étnica, convicção religiosa, opinião política, filiação sindical, saúde,
  vida sexual, dado genético ou biométrico). O texto do inciso não foi relido nesta rodada.
- Base: consentimento específico e destacado, para finalidades específicas (I); ou, sem consentimento, só quando
  indispensável para: obrigação legal, políticas públicas, pesquisa, exercício regular de direitos, proteção da vida,
  tutela da saúde, prevenção à fraude e segurança na autenticação de cadastro eletrônico (II, a a g).
- §1: vale para qualquer tratamento que **revele** dado sensível e possa causar dano. §3: compartilhar dado sensível
  para vantagem econômica pode ser vedado ou regulado pela ANPD. §4: dado de saúde entre controladores para vantagem
  econômica é vedado, com exceções.
- CPF, RG e dado bancário não estão na lista do art. 5, II: são pessoais comuns, mas o SIL trata como sensível por
  política interna (cifra). Ver `.claude/skills/nestjs-seguranca-solid/references/criptografia-dados-sensiveis.md`.

## Criança e adolescente (art. 14)
Melhor interesse; consentimento específico e em destaque de ao menos um dos pais ou responsável (§1); esforço razoável
para verificar (§5); jogos e aplicações não podem exigir mais dado que o estritamente necessário (§4).
O SIL é para afiliados adultos: se o cadastro não barra menor, **confirmar com advogado**.

## URLs lidas (2026-11-30)
- `L` arts. 6, 7, 8, 9, 11, 14 (resumo de modelo).
- Res. CD/ANPD 2/2022, art. 4 (alto risco: critério geral + específico, incluindo uso de dado sensível):
  https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-2-de-27-de-janeiro-de-2022

## Não verificado
- Texto literal dos incisos do art. 5 (II) e do art. 10.
- Guia de legítimo interesse (só o link, não aberto) e se há guia ANPD específico sobre consentimento.
- Se o SIL de fato trata dado sensível do art. 5, II (o monitor não trata: `docs/LGPD_MONITOR.md`, seção 3).
