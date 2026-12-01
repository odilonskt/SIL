# Heurísticas, formulários e linguagem simples

Fontes (lidas em 2026-11-30, via WebFetch, que devolve resumo de modelo e não HTML bruto):
- https://www.nngroup.com/articles/ten-usability-heuristics/ (publicado em 24/04/1994, revisado em 30/01/2024)
- https://www.nngroup.com/articles/web-form-design/ ("Website Forms Usability: Top 10 Recommendations", 01/05/2016)
- https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2025/lei/L15263.htm (Lei 15.263/2025, assinada em 14/11/2025, DOU 17/11/2025)

## As 10 heurísticas (NN/g)
1. Visibilidade do estado do sistema. 2. Correspondência entre o sistema e o mundo real (linguagem do usuário, sem jargão interno).
3. Controle e liberdade do usuário (desfazer, cancelar). 4. Consistência e padrões. 5. Prevenção de erros
("as boas mensagens de erro são importantes, mas os melhores desenhos previnem o problema"). 6. Reconhecer em vez de lembrar.
7. Flexibilidade e eficiência. 8. Design estético e minimalista. 9. Ajudar a reconhecer, diagnosticar e corrigir erros
(linguagem simples, sem código de erro, dizer o problema e sugerir a solução). 10. Ajuda e documentação.

## Formulário: 10 recomendações (NN/g, 2016)
1. Formulário curto: corte campo que dá para obter de outro modo ou depois.
2. Agrupe rótulo e campo; rótulo perto do campo, acima no celular.
3. Uma coluna; exceção para campos curtos e ligados (cidade, UF, CEP).
4. Ordem lógica e Tab coerente; valores mais comuns primeiro.
5. Evite placeholder ("causa muitos problemas de usabilidade").
6. Tipo e tamanho do campo conforme a entrada; rádio em vez de lista para 2 ou 3 opções.
7. Distinga obrigatório de opcional; poucos opcionais, bem marcados.
8. Explique o formato antes ("não faça o usuário adivinhar a regra da senha").
9. Sem botão Limpar ou Reiniciar; em formulário sensível, Cancelar com menos destaque que Enviar.
10. Erro bem visível e específico; não só cor; manter o que o usuário digitou.

## Linguagem simples (Lei 15.263/2025)
- Art. 4: conjunto de técnicas para passar a informação de forma clara e objetiva, para o cidadão localizar, entender e usar a informação pelas palavras, estrutura e layout.
- Art. 3: princípios (por exemplo, I colocar o cidadão no centro; VI facilitar o exercício de direitos).
- Alcance (art. 1): administração pública direta e indireta. A lei não cobre empresa privada: use como referência de boa prática, não como obrigação do SIL.
- Não lido: o guia do portal gov.br ("escrevendo para o seu usuário", publicado em 27/11/2019, atualizado em 16/08/2021): só a introdução veio; as subpáginas com as dicas deram 404.

## No SIL
- Seguem: rótulo visível, `autoComplete`, regras de senha antes do erro (`Auth.register.reqLength` etc.), uma coluna, mensagens em pt, botão de enviar com estado ("Criando conta...").
- Revisar: placeholder "seu@email.com" e "Seu nome" convivem com rótulo (ok); falta marcar obrigatório x opcional de modo explícito em formulários além do cadastro (não conferi todos); "Email" x "e-mail" na mesma tela (`pt.json`).

## Não verificado
- GOV.BR Design System (gov.br/ds/components/input, /message): conteúdo não renderiza para o WebFetch; sem leitura direta.
- Se a NN/g mudou as páginas depois das datas de revisão acima.
