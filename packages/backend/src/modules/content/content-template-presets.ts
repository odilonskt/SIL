import { formatBRL, renderTemplate } from './utils/render-template';
import { buildTemplateFacts } from './utils/template-facts';

/** Estilos do passo "Estilo" do assistente do Modelo de Venda (#488). */
export const PRESET_STYLES = ['RELAMPAGO', 'CUPOM', 'ACHADINHO', 'PREMIUM', 'NOVIDADE'] as const;
export type PresetStyle = (typeof PRESET_STYLES)[number];

export interface ContentTemplatePreset {
  id: string;
  name: string;
  style: PresetStyle;
  body: string;
  /**
   * Corpo curto para o canal cujo limite o corpo padrão não respeita (#488). Só o X (280) pede: nos demais o
   * limite é de 1.024 caracteres ou mais e o corpo padrão cabe.
   */
  variants?: { X: string };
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
//
// Apelo emocional SEM afirmação falsa (BR-CONT-001): a emoção vem de ocasião e
// de convite ("pensando em presentear alguém?"), nunca de urgência, escassez
// ou depoimento que o dado não sustenta. Todo fato fica na MESMA linha da sua
// variável: sem o dado, renderTemplate() remove a linha inteira e o texto
// continua verdadeiro. A lista de frases proibidas está em
// content-template-presets.spec.ts.
export const CONTENT_TEMPLATE_PRESETS: ContentTemplatePreset[] = [
  {
    id: 'oferta-com-desconto',
    name: 'Oferta com desconto',
    style: 'RELAMPAGO',
    // Sem markdown (~~riscado~~, **negrito**): os publishers mandam texto
    // puro, sem parse_mode — formatação assim apareceria literal na mensagem.
    body: '🔥 {nome} em oferta!\n\nDe {preco_original} por apenas {preco}\n\n👉 {link}',
    variants: { X: '⚡ {nome}\nDe {preco_original} por {preco}\n{link}' },
  },
  {
    id: 'achadinho-direto',
    name: 'Achadinho direto ao ponto',
    style: 'ACHADINHO',
    body: '{nome} — {preco}\n\nLink: {link}',
    variants: { X: '{nome} — {preco}\n{link}' },
  },
  {
    id: 'prazo-do-cupom',
    name: 'Prazo do cupom (urgência real)',
    style: 'CUPOM',
    // A urgência é o prazo REAL do cupom: a linha cita {cupom} e {validade}, então some sozinha sem cupom válido.
    body: '⏳ Cupom {cupom}: vale até {validade}\n\n{nome} por {preco}\n\n👉 {link}\n\n(link de afiliado)',
    variants: { X: '⏳ Cupom {cupom} até {validade}\n{nome} por {preco}\n{link}' },
  },
  {
    id: 'achado-em-destaque',
    name: 'Achado em destaque',
    style: 'ACHADINHO',
    body: '👀 Olha esse achado: {nome}\n\nPor {preco} em {marketplace}\n\n👉 {link}',
    variants: { X: '👀 {nome}\n{preco} em {marketplace}\n{link}' },
  },
  {
    id: 'cupom',
    name: 'Cupom de desconto',
    style: 'CUPOM',
    body: '🎟️ Cupom {cupom} em {marketplace}\n\nVálido até {validade}\n\n👉 {link}\n\n(link de afiliado)',
    variants: { X: '🎟️ Cupom {cupom} em {marketplace}\nVálido até {validade}\n{link}' },
  },
  {
    id: 'presente-afeto',
    name: 'Presente com carinho',
    style: 'PREMIUM',
    body: '🎁 Pensando em presentear alguém especial?\n\n{nome} por {preco}\n\n💌 {link}',
    variants: { X: '🎁 {nome} por {preco}\n{link}' },
  },
  {
    id: 'autocuidado',
    name: 'Um mimo pra você',
    style: 'PREMIUM',
    body: 'Que tal se dar um mimo? 💛\n\n{nome} por {preco}\n\n👉 {link}',
    variants: { X: '💛 {nome} por {preco}\n{link}' },
  },
  {
    id: 'curiosidade',
    name: 'Curiosidade',
    style: 'ACHADINHO',
    body: 'Já viu esse? 👀\n\n{nome}\n\nPor {preco} em {marketplace}\n\n🔗 {link}',
    variants: { X: 'Já viu esse? 👀\n{nome} por {preco}\n{link}' },
  },
  {
    id: 'queda-de-preco',
    name: 'Queda de preço (só com preço anterior)',
    style: 'RELAMPAGO',
    // "Antes" cita {preco_original}: só aparece quando o preço anterior é maior que o atual (template-facts.ts).
    body: '📉 Antes: {preco_original}\nAgora: {preco}\n\n{nome}\n\n👉 {link}',
    variants: { X: '📉 {nome}\nAntes: {preco_original}\nAgora: {preco}\n{link}' },
  },
  {
    id: 'selecao-premium',
    name: 'Seleção premium',
    style: 'PREMIUM',
    body: '✨ Da nossa seleção: {nome}\n\n{preco} em {marketplace}\n\n👉 {link}',
    variants: { X: '✨ {nome}\n{preco} em {marketplace}\n{link}' },
  },
  {
    id: 'novo-na-selecao',
    name: 'Novo na seleção',
    style: 'NOVIDADE',
    // "Novo" é verdade para quem segue o canal (acabou de entrar na seleção), nunca "lançamento" do produto.
    body: '🆕 Novo por aqui: {nome}\n\n{preco} em {marketplace}\n\n👉 {link}',
    variants: { X: '🆕 {nome}\n{preco} em {marketplace}\n{link}' },
  },
];

/** Oferta de exemplo da prévia (#488): rotulada como exemplo na tela, nunca um produto real. */
const SAMPLE_PRODUCT = {
  name: 'Produto de exemplo',
  description: '',
  price: 80,
  originalPrice: 100,
};
const SAMPLE_FACTS = buildTemplateFacts(SAMPLE_PRODUCT, {
  link: 'https://exemplo.com/l/abc123',
  marketplace: 'Marketplace',
  coupon: {
    code: 'EXEMPLO10',
    kind: 'PERCENT',
    value: 10,
    expiresAt: new Date('2030-12-31T00:00:00Z'),
  },
});

export const SAMPLE_OFFER = {
  name: SAMPLE_PRODUCT.name,
  price: formatBRL(SAMPLE_PRODUCT.price),
  originalPrice: formatBRL(SAMPLE_PRODUCT.originalPrice),
};

/** Presets com o texto renderizado sobre a oferta de exemplo, para a galeria (#488). */
export function presetsWithPreview() {
  return CONTENT_TEMPLATE_PRESETS.map((preset) => ({
    ...preset,
    preview: renderTemplate(preset.body, SAMPLE_FACTS),
    ...(preset.variants && {
      variantPreviews: { X: renderTemplate(preset.variants.X, SAMPLE_FACTS) },
    }),
  }));
}

/**
 * Modelo automático do compose: escolhe o preset pelo dado que existe de verdade (cupom vendável, depois preço
 * anterior), para não perder a informação mais forte nem afirmar o que não há (BR-CONT-001).
 */
export function pickAutomaticPreset(facts: {
  cupom?: string;
  preco_original?: string;
}): ContentTemplatePreset {
  let id = 'achado-em-destaque';
  if (facts.cupom) {
    id = 'prazo-do-cupom';
  } else if (facts.preco_original) {
    id = 'oferta-com-desconto';
  }
  return CONTENT_TEMPLATE_PRESETS.find((preset) => preset.id === id)!;
}
