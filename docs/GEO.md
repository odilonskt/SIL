# GEO e AEO (ser citado por buscadores com IA)

Camada 2 do SEO. A fundação técnica está em `docs/SEO.md`.

## Como escrever uma página citável

- O primeiro parágrafo responde à pergunta do título em até 100 palavras, sem depender do resto da página.
- Cada `##` é uma pergunta, respondida logo abaixo. Sem "como vimos acima".
- Perguntas frequentes no `faq` do post: o mesmo texto aparece na página e no JSON-LD.
- Só afirmar o que o produto faz hoje. Número, estatística e depoimento só com fonte e, se for de pessoa, com
  consentimento. Nada de promessa de venda ou de comissão.
- Ao mudar o produto, revisar os posts e `content/docs`, e preencher `updated`.
- `src/lib/blog-content.test.ts` confere o começo, as perguntas e a afirmação sobre cliques (BR-LINK-009).

## Como descrever o SIL (usar o mesmo texto em todo lugar)

O texto de `Seo.description` em `packages/frontend/messages/pt.json`, também no perfil de redes e em diretórios.
Wikidata e perfis oficiais dependem do dono; só dados da empresa.

## Rastreadores de IA

Nenhum é bloqueado (`app/robots.ts`). Bloquear é decisão do dono, registrada aqui com o motivo.

## Medição mensal (manual)

Perguntas fixas. Faça cada uma, sem estar logado, no Google (modo IA), Bing Copilot, ChatGPT, Perplexity e Claude:

1. O que é automação de afiliados?
2. Como gerar um link de afiliado?
3. Como divulgar ofertas no Telegram?
4. Como automatizar a divulgação de ofertas de afiliado?
5. Qual ferramenta publica ofertas de afiliado em vários canais?
6. Como divulgar ofertas da Shopee como afiliado?
7. Afiliado precisa se preocupar com a LGPD?
8. Preciso avisar que um link é de afiliado?
9. O que é o SIL, ferramenta para afiliados?
10. Quanto custa uma ferramenta de automação para afiliados?

As perguntas foram escritas a partir do produto: não há, por enquanto, perguntas reais de afiliados. Troque-as quando
houver (suporte ou grupos), sem copiar nome ou contato de ninguém.

- **Taxa de menção:** respostas que citam o SIL ÷ respostas conferidas.
- **Participação:** menções ao SIL ÷ menções a todas as ferramentas citadas.
- **Citações:** respostas com link para o site.

| Mês | Respostas conferidas | Menções ao SIL | Menções no total | Respostas com link | Fato errado visto |
| --- | --- | --- | --- | --- | --- |
| | | | | | |

A primeira linha preenchida é a linha de base. Não envie dado de usuário nas perguntas.
