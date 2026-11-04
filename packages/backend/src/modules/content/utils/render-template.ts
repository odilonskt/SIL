const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function formatBRL(value: number): string {
  return brlFormatter.format(value);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Substitui placeholders {{campo}} por valores de PRODUCT_FACTS reais,
// escapando o conteúdo — o template em si é GENERATED_CONTENT (escrito
// pelo usuário), nunca inventa preço/desconto/disponibilidade/avaliação.
const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;
const COUPON_FACTS = ['couponCode', 'couponDiscount', 'couponExpires'];

// Mesma sintaxe de placeholder do renderTemplate (aceita espaços internos).
export function templateUsesCoupon(body: string): boolean {
  return [...body.matchAll(PLACEHOLDER)].some((m) => COUPON_FACTS.includes(m[1]));
}

export function renderTemplate(body: string, facts: Record<string, string>): string {
  return body.replace(PLACEHOLDER, (match, key: string) => {
    const value = facts[key];
    return value !== undefined ? escapeHtml(value) : match;
  });
}
