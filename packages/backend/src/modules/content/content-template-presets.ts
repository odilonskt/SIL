export interface ContentTemplatePreset {
  id: string;
  name: string;
  body: string;
}

// Templates prontos pra quem não quer escrever do zero — só texto com os
// mesmos placeholders que renderTemplate() já substitui por dados reais do
// produto (nunca preço/desconto inventado). O usuário escolhe um, ele entra
// no campo de texto, e pode editar livremente antes de salvar como o
// template dele.
//
// Sintaxe pt-BR de chave simples (issue #194, ver design.md D1 da change
// `validar-templates-de-conteudo`); presets antigos usavam `{{productName}}`
// etc. `{desconto}` não é usado aqui: sem a issue #184 (desconto verificado)
// a variável nunca tem valor e a linha sempre seria removida — nenhum
// preset pronto deve depender dela ainda.
export const CONTENT_TEMPLATE_PRESETS: ContentTemplatePreset[] = [
  {
    id: 'oferta-com-desconto',
    name: 'Oferta com desconto',
    // Sem markdown (~~riscado~~, **negrito**): os publishers mandam texto
    // puro, sem parse_mode — formatação assim apareceria literal na mensagem.
    body: '🔥 {nome} em oferta!\n\nDe {preco_original} por apenas {preco}\n\n👉 {link}',
  },
  {
    id: 'achadinho-direto',
    name: 'Achadinho direto ao ponto',
    body: '{nome} — {preco}\n\nLink: {link}',
  },
  {
    id: 'urgencia-estoque',
    name: 'Urgência (estoque/tempo limitado)',
    body: '⚡ Corre que é por tempo limitado!\n\n{nome} de {preco_original} por {preco}\n\n🔗 {link}',
  },
  {
    id: 'recomendacao-pessoal',
    name: 'Recomendação pessoal',
    body: 'Andei usando e recomendo: {nome}.\n\nPor {preco} vale muito a pena 👇\n{link}',
  },
  {
    id: 'cupom',
    name: 'Cupom de desconto',
    body: '🎟️ Cupom {cupom} em {marketplace}\n\nVálido até {validade}\n\n👉 {link}\n\n(link de afiliado)',
  },
];
