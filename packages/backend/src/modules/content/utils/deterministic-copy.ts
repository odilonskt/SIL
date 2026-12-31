import { createHash } from 'crypto';
import { SocialPlatform } from '../../../../generated/prisma/client';
import { getChannelCharLimit } from '../channel-char-limits';
import { renderTemplate } from './render-template';
import { AFFILIATE_DISCLOSURE, buildTemplateFacts, CouponFactsInput } from './template-facts';

/**
 * Montagem automática de texto por REGRAS (sem LLM): o "anúncio pronto" que não custa cota, não depende de
 * provedor e dá sempre o mesmo texto para a mesma entrada. Função pura: sem banco, sem relógio, sem aleatório.
 *
 * Garantias (cada uma tem teste):
 * - só usa os fatos recebidos (nome, preços, cupom, link, marketplace): nenhuma frase afirma nada além deles;
 * - o conjunto de textos é fechado e não contém depoimento ("recomendo", "usei"), urgência nem escassez
 *   ("corre", "últimas unidades", "tempo limitado") nem percentual de desconto: nada disso é verificável aqui;
 * - mesma entrada, mesmo texto; a variação entre canais/produtos vem de um hash estável, não de sorteio;
 * - respeita o limite do canal encurtando só o NOME do produto; link e assinatura nunca são cortados.
 */

export type AutoCopyLayout = 'cupom' | 'oferta' | 'preco' | 'simples';

export interface AutoCopyInput {
  product: { name: string; price: number | null; originalPrice: number | null };
  /** Já filtrado por validade (ativo e dentro do período): sem cupom válido, passe null. */
  coupon: CouponFactsInput | null;
  link: string;
  marketplace: string;
  platform: SocialPlatform;
  /** Assinatura do canal já resolvida; vai ao fim do texto e nunca é cortada. */
  signature?: string;
  /** Estabiliza a escolha da variante (ex.: id do link). Padrão: o nome do produto. */
  seed?: string;
}

export interface AutoCopyResult {
  text: string;
  layout: AutoCopyLayout;
  charCount: number;
  limit: number;
  /** O nome do produto foi encurtado para caber no limite do canal. */
  truncated: boolean;
  warnings: string[];
}

// Variáveis do conjunto fechado de render-template.ts; `{desconto}` fica de fora de propósito (sem desconto
// verificado, #184). Em todo layout, exceto `cupom`, `{nome}` aparece exatamente uma vez: o encurtamento depende disso.
export const AUTO_COPY_VARIANTS: Readonly<Record<AutoCopyLayout, readonly string[]>> = {
  cupom: [
    `🎟️ Cupom {cupom} em {marketplace}\n\nVálido até {validade}\n\n👉 {link}\n\n(${AFFILIATE_DISCLOSURE})`,
    `🎟️ Use o cupom {cupom} em {marketplace}\n\nVálido até {validade}\n\n🔗 {link}\n\n(${AFFILIATE_DISCLOSURE})`,
  ],
  oferta: [
    '🔥 {nome} em oferta!\n\nDe {preco_original} por apenas {preco}\n\n👉 {link}',
    '{nome} com preço menor: de {preco_original} por {preco}\n\n🔗 {link}',
    '💰 {nome}\n\nDe {preco_original} por {preco}\n\nConfira: {link}',
  ],
  preco: [
    '{nome} — {preco}\n\n👉 {link}',
    '{nome} por {preco}\n\n🔗 {link}',
    '🛒 {nome}: {preco}\n\nConfira: {link}',
  ],
  simples: ['{nome}\n\n👉 {link}', '🛒 {nome}\n\n🔗 {link}', '{nome}\n\nConfira: {link}'],
};

/** Nome mínimo que ainda vale encurtar; abaixo disso o texto fica acima do limite e só avisa. */
const MIN_NAME_CHARS = 12;
const ELLIPSIS = '…';

function validPrice(value: number | null): number | null {
  return value !== null && Number.isFinite(value) && value > 0 ? value : null;
}

/** Preço <= 0 ou inválido vira "sem preço"; espaços e quebras de linha do nome viram um espaço só. */
function sanitizeProduct(product: AutoCopyInput['product']): AutoCopyInput['product'] {
  return {
    name: product.name.replace(/\s+/g, ' ').trim(),
    price: validPrice(product.price),
    originalPrice: validPrice(product.originalPrice),
  };
}

export function chooseLayout(
  product: Pick<AutoCopyInput['product'], 'price' | 'originalPrice'>,
  coupon: CouponFactsInput | null,
): AutoCopyLayout {
  if (coupon?.code) return 'cupom';
  const price = validPrice(product.price);
  const originalPrice = validPrice(product.originalPrice);
  // "De X por Y" só quando o preço original guardado é maior que o atual: comparação dos dois fatos, sem % calculado.
  if (price !== null && originalPrice !== null && originalPrice > price) return 'oferta';
  if (price !== null) return 'preco';
  return 'simples';
}

function pickVariant(variants: readonly string[], key: string): string {
  const digest = createHash('sha256').update(key).digest();
  return variants[digest.readUInt32BE(0) % variants.length];
}

/** Encurta o nome para no máximo `max` caracteres, em fronteira de palavra, terminando em reticências. */
export function shortenName(name: string, max: number): string {
  if (name.length <= max) return name;
  let cut = name.slice(0, max - ELLIPSIS.length);
  // Não deixa metade de um par substituto (emoji) no fim.
  const last = cut.charCodeAt(cut.length - 1);
  if (last >= 0xd800 && last <= 0xdbff) cut = cut.slice(0, -1);
  const lastSpace = cut.lastIndexOf(' ');
  if (lastSpace >= Math.floor(cut.length * 0.6)) cut = cut.slice(0, lastSpace);
  return cut.replace(/[\s,;:.\-–—(/|]+$/u, '') + ELLIPSIS;
}

export function composeDeterministicCopy(input: AutoCopyInput): AutoCopyResult {
  const product = sanitizeProduct(input.product);
  const layout = chooseLayout(product, input.coupon);
  const body = pickVariant(
    AUTO_COPY_VARIANTS[layout],
    `${input.seed ?? product.name}|${layout}|${input.platform}`,
  );
  const limit = getChannelCharLimit(input.platform);
  const signature = input.signature?.trim();
  const signatureBlock = signature ? `\n\n${signature}` : '';

  const render = (name: string): string =>
    renderTemplate(
      body,
      buildTemplateFacts(
        { ...product, description: '', name },
        { link: input.link, marketplace: input.marketplace, coupon: input.coupon },
      ),
    ) + signatureBlock;

  const warnings: string[] = [];
  let truncated = false;
  let text = render(product.name);

  // Só o nome varia de tamanho e aparece uma vez (menos no layout de cupom, que nem o usa): dá para calcular quanto cabe.
  if (text.length > limit && layout !== 'cupom') {
    const room = limit - (render('X').length - 1);
    if (room >= MIN_NAME_CHARS) {
      text = render(shortenName(product.name, room));
      truncated = true;
      warnings.push(
        `Nome do produto encurtado para caber no limite de ${limit} caracteres do canal ${input.platform}`,
      );
    }
  }
  if (text.length > limit) {
    warnings.push(
      `Texto com ${text.length} caracteres excede o limite de ${limit} do canal ${input.platform}`,
    );
  }

  return { text, layout, charCount: text.length, limit, truncated, warnings };
}
