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
export function renderTemplate(body: string, facts: Record<string, string>): string {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) => {
    const value = facts[key];
    return value !== undefined ? escapeHtml(value) : match;
  });
}
