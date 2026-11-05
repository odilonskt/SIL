/**
 * Lógica pura de tradução da sintaxe antiga de template (`{{productName}}`,
 * chave dupla, nomes em inglês) para a nova (`{nome}`, chave simples,
 * pt-BR) — ver `openspec/changes/validar-templates-de-conteudo/design.md`
 * D1. Usada pelo script de migração de dados em
 * `prisma/scripts/migrate-content-template-syntax.ts` (mantida em `src/`
 * pra poder ser testada por `yarn test`, já que o `rootDir` do Jest é
 * `src` e não cobre `prisma/`).
 */

export const OLD_TO_NEW_TEMPLATE_VARIABLE: Record<string, string> = {
  productName: 'nome',
  price: 'preco',
  originalPrice: 'preco_original',
  discountPercent: 'desconto',
  link: 'link',
  marketplace: 'marketplace',
  couponCode: 'cupom',
  couponExpires: 'validade',
};

// Sem par no conjunto fechado novo (issue #194): template que as use não é
// convertido, entra num relatório pra decisão manual.
export const UNSUPPORTED_OLD_TEMPLATE_VARIABLES = ['productDescription', 'couponDiscount'];

const OLD_PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;

export function usesUnsupportedVariable(body: string): boolean {
  return [...body.matchAll(OLD_PLACEHOLDER)].some((m) =>
    UNSUPPORTED_OLD_TEMPLATE_VARIABLES.includes(m[1]),
  );
}

export function translateTemplateBody(body: string): string {
  return body.replace(OLD_PLACEHOLDER, (match, key: string) => {
    const translated = OLD_TO_NEW_TEMPLATE_VARIABLE[key];
    return translated ? `{${translated}}` : match;
  });
}
