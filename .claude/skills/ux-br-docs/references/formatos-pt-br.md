# Formatos pt-BR (CPF, CNPJ, CEP, telefone, R$, data) e i18n

Fontes (lidas em 2026-11-30):
- https://www.planalto.gov.br/ccivil_03/leis/l9069.htm (Lei 9.069/1995, art. 1, §1 e §2: lida)
- https://www.gov.br/receitafederal/pt-br/assuntos/noticias/2024/outubro/cnpj-tera-letras-e-numeros-a-partir-de-julho-de-2026 (notícia de 16/10/2024; a página mostra "atualizado em 29/10/2026", data que parece erro: confirmar)
- https://www.correios.com.br/enviar/precisa-de-ajuda/tudo-sobre-cep (lida)
- Só por resumo de busca, sem abrir a página: Receita (CNPJ alfanumérico, perguntas e respostas e manual de DV em gov.br/receitafederal), Anatel (Resolução 553/2010, nono dígito).

## Fatos confirmados
- Moeda (Lei 9.069/1995, art. 1, §1): "as importâncias em dinheiro serão grafadas precedidas do símbolo R$". §2: o centavo se escreve em forma decimal, "precedida da vírgula que segue a unidade". Ou seja, R$ 1.234,56 (o ponto de milhar é convenção, não está nesse parágrafo).
- CEP (Correios): conjunto numérico de oito algarismos, com hífen depois dos cinco primeiros; os três após o hífen são o sufixo. Máscara 00000-000.
- CNPJ: 14 posições. As 8 primeiras (raiz) e as 4 seguintes (ordem do estabelecimento) podem ter letras e números; os 2 dígitos verificadores são numéricos (IN RFB 2.229, de 15/10/2024). CNPJ já existente não muda e continua válido. A transição é progressiva a partir de julho de 2026; um resumo de busca cita aviso da Receita de 02/07/2026 com início em 31/07/2026, que não consegui abrir (a página pede autenticação): data exata é "Não verificado". O dígito verificador continua em módulo 11, com a letra valendo o código ASCII menos 48 (A = 17), segundo resumo de busca das perguntas e respostas da Receita.
- CPF: 11 dígitos, os dois últimos são verificadores (módulo 11), segundo resumo de busca de material da Receita e do Tesouro.
- Celular: o 9 foi acrescentado à esquerda, formato 9XXXX-XXXX, Resolução Anatel 553/2010 (resumo de busca de página gov.br/anatel); fixo segue com 8 dígitos. Prefixo país +55 e DDD de 2 dígitos: sem leitura direta.

## Regras práticas (derivadas, não normativas)
- Guarde só dígitos e formate na tela; aceite colar com pontos, traço e espaço.
- CPF e CNPJ: validar dígito verificador, mas CNPJ com letras nas 12 primeiras posições é válido; use rotina do módulo 11 alfanumérico, não regex `\d{14}`.
- Valor: formate com `Intl.NumberFormat(locale, { style: "currency", currency: "BRL" })` e nunca monte "R$" + `toFixed(2)` à mão. Dinheiro em centavos inteiros (o SIL usa `priceInCents`).
- Não coletar CPF ou CNPJ sem motivo de negócio (LGPD: ver skill `lgpd-docs`).

## No SIL
- Dinheiro: `pricing-matrix.tsx` (`formatPlanPrice(locale, cents)`) usa `Intl` com `useLocale()`, então `pt` tende a dar "R$ 49,90" e `en` o formato inglês com BRL; `billing-page.tsx:40,44` fixa `"pt-BR"`. Não executei para ver a saída.
- Há 32 arquivos de componentes com `Intl`, `toLocaleString` ou `R$` (grep); não revisei um a um.
- CPF/CNPJ: não existe validação nem campo no frontend (grep zero) nem no backend (só comentário em `global-exception.filter.ts:242`). Se um dia houver, tem de aceitar CNPJ alfanumérico.
- CEP, telefone e data: não encontrei campo nem máscara dedicada; formato de data em telas não conferido.
- i18n: `i18n/config.ts` tem pt, en, es, zh, ja, ko, ar (padrão pt; ar RTL). Em `en`, `es`, etc., o valor em BRL sai no formato do idioma da tela, e a nota "Valores em reais (BRL), cobrados em reais." (`Pricing.currencyNote`) ajuda a deixar a moeda clara.

## Não verificado
- Fonte oficial lida para a máscara do CPF (000.000.000-00), para o formato dd/mm/aaaa (o Manual de Redação do Itamaraty veio bloqueado por anti-spam; o da Presidência usa data por extenso, "4 de março de 1998", segundo resumo de busca) e para o ponto de milhar.
- Telefone: página da Anatel não aberta (resumo de busca).
- Data de início do CNPJ alfanumérico (31/07/2026 x julho de 2026, e uma fonte estadual diz 01/07/2026: divergência não resolvida).
