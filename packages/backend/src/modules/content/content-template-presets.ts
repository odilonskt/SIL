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
export const CONTENT_TEMPLATE_PRESETS: ContentTemplatePreset[] = [
  {
    id: 'oferta-com-desconto',
    name: 'Oferta com desconto',
    // Sem markdown (~~riscado~~, **negrito**): os publishers mandam texto
    // puro, sem parse_mode — formatação assim apareceria literal na mensagem.
    body: '🔥 {{productName}} com {{discountPercent}} de desconto!\n\nDe {{originalPrice}} por apenas {{price}}\n\n{{productDescription}}\n\n👉 {{link}}',
  },
  {
    id: 'achadinho-direto',
    name: 'Achadinho direto ao ponto',
    body: '{{productName}} — {{price}}\n\n{{productDescription}}\n\nLink: {{link}}',
  },
  {
    id: 'urgencia-estoque',
    name: 'Urgência (estoque/tempo limitado)',
    body: '⚡ Corre que é por tempo limitado!\n\n{{productName}} de {{originalPrice}} por {{price}} ({{discountPercent}} OFF)\n\n{{productDescription}}\n\n🔗 {{link}}',
  },
  {
    id: 'recomendacao-pessoal',
    name: 'Recomendação pessoal',
    body: 'Andei usando e recomendo: {{productName}}.\n\n{{productDescription}}\n\nPor {{price}} vale muito a pena 👇\n{{link}}',
  },
  {
    id: 'cupom',
    name: 'Cupom de desconto',
    body: '🎟️ Cupom {{couponCode}}: {{couponDiscount}} em {{marketplace}}\n\nVálido até {{couponExpires}}\n\n👉 {{link}}\n\n(link de afiliado)',
  },
];
