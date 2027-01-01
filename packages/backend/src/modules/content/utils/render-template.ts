const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function formatBRL(value: number): string {
  return brlFormatter.format(value);
}

// Conjunto FECHADO de variáveis da issue #194: chave simples, nomes em
// pt-BR. Substitui a sintaxe antiga `{{productName}}` (ver design.md D1 da
// change `validar-templates-de-conteudo` pra tabela de tradução/migração).
export const TEMPLATE_VARIABLES = [
  'nome',
  'preco',
  'preco_original',
  'desconto',
  'link',
  'cupom',
  'validade',
  'marketplace',
] as const;

export type TemplateVariable = (typeof TEMPLATE_VARIABLES)[number];

function isTemplateVariable(value: string): value is TemplateVariable {
  return (TEMPLATE_VARIABLES as readonly string[]).includes(value);
}

/** Erro de domínio: variável fora do conjunto fechado no body de um template. */
export class UnknownTemplateVariableError extends Error {
  constructor(public readonly unknownVariables: string[]) {
    super(
      `Variável de template desconhecida: ${unknownVariables.join(', ')}. ` +
        `Variáveis válidas: ${TEMPLATE_VARIABLES.join(', ')}`,
    );
    this.name = 'UnknownTemplateVariableError';
  }
}

// Chave simples: {nome}, {preco_original}, etc. `\w+` (não só minúsculas)
// de propósito: também precisa casar um nome de variável de sintaxe antiga
// que tenha sobrado sem migrar (ex.: `{{productName}}` tem `{productName}`
// como substring) pra ela ser rejeitada como variável desconhecida, nunca
// ignorada e deixada literal na mensagem.
const PLACEHOLDER = /\{(\w+)\}/g;

export function placeholdersIn(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => m[1]);
}

/** Variáveis citadas num body, únicas, sem filtrar pelo conjunto fechado. */
export function placeholdersUsedIn(body: string): string[] {
  return [...new Set(placeholdersIn(body))];
}

/**
 * Lança `UnknownTemplateVariableError` se o body usar alguma variável fora
 * do conjunto fechado. Chamado ao salvar (create/update) um ContentTemplate
 * ou uma ChannelSignature — nunca deixa variável desconhecida virar texto
 * literal em produção (ela teria sido ignorada pelo renderTemplate antigo).
 */
export function validateTemplateVariables(body: string): void {
  const unknown = [...new Set(placeholdersIn(body))].filter((v) => !isTemplateVariable(v));
  if (unknown.length > 0) {
    throw new UnknownTemplateVariableError(unknown);
  }
}

/** Usado por regras de "canal de venda": todo template precisa citar {link}. */
export function templateHasLink(body: string): boolean {
  return placeholdersIn(body).includes('link');
}

const COUPON_VARIABLES: TemplateVariable[] = ['cupom', 'validade'];

// Mesma sintaxe de placeholder do renderTemplate.
export function templateUsesCoupon(body: string): boolean {
  return placeholdersIn(body).some((v) => (COUPON_VARIABLES as string[]).includes(v));
}

export type TemplateFacts = Partial<Record<TemplateVariable, string>>;

/**
 * Substitui as variáveis do conjunto fechado por valores de `facts`. Nunca
 * escapa HTML/markdown aqui — texto puro; quem escapa por canal é o
 * publisher de cada canal, depois da substituição (issue #72, ver
 * design.md "Escape de canal depois da substituição").
 *
 * Uma variável sem valor resolvido em `facts` (chave ausente ou string
 * vazia) remove a LINHA INTEIRA que a contém, nunca vira string vazia.
 */
export function renderTemplate(body: string, facts: TemplateFacts): string {
  return body
    .split('\n')
    .filter((line) => {
      const vars = placeholdersIn(line);
      return vars.every((v) => {
        const value = isTemplateVariable(v) ? facts[v] : undefined;
        return value !== undefined && value !== '';
      });
    })
    .map((line) =>
      line.replace(PLACEHOLDER, (match, key: string) => {
        if (!isTemplateVariable(key)) return match;
        return facts[key] ?? '';
      }),
    )
    .join('\n');
}
