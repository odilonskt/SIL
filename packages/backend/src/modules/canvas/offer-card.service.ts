import { createHmac, randomBytes } from 'node:crypto';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as QRCode from 'qrcode';
import { formatBRL } from '../content/utils/render-template';
import { timingSafeStringEqual } from '../shared/crypto/timing-safe-equal';
import { egressTransport } from '../shared/http/safe-fetch';
import { CANVAS_FORMATS } from './canvas.constants';
import { CANVAS_RENDERER, CanvasRenderer } from './canvas-renderer';

export const OFFER_CARD_FORMATS = ['feed', 'stories'] as const;
export const OFFER_CARD_THEMES = ['light', 'dark'] as const;
export type OfferCardFormat = (typeof OFFER_CARD_FORMATS)[number];
export type OfferCardTheme = (typeof OFFER_CARD_THEMES)[number];

export interface OfferCardData {
  format: OfferCardFormat;
  theme: OfferCardTheme;
  title: string;
  price: number;
  /** Só o preço anterior conferido no histórico (BR-CONT-013). */
  originalPrice: number | null;
  imageUrl: string;
  link: string;
  handle?: string;
}

// Só as CDNs de imagem das lojas que devolvem dados de produto.
const IMAGE_HOSTS = [
  'susercontent.com',
  'shopee.com.br',
  'mlstatic.com',
  'alicdn.com',
  'aliexpress-media.com',
  'ebayimg.com',
];
const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const IMAGE_DEADLINE_MS = 8_000;
// Cobre um post agendado para daqui a 30 dias.
const LINK_TTL_MS = 45 * 86_400_000;
// O que cabe em 2 linhas no quadrado e em 3 nos Stories.
const TITLE_MAX: Record<OfferCardFormat, number> = { feed: 70, stories: 110 };

// Tokens do design system do SIL (globals.css) convertidos para hex.
const COLORS = {
  light: { background: '#ffffff', text: '#0a0a0a', muted: '#696969' },
  dark: { background: '#0a0a0a', text: '#fafafa', muted: '#a1a1a1' },
};
// `primary` e `primary-foreground`: o verde só no destaque, com texto escuro nos dois temas.
const SEAL = { backgroundColor: '#16ff4c', textColor: '#0a0a0a' };

type Box = [x: number, y: number, width: number, height: number];
const LAYOUT: Record<
  OfferCardFormat,
  Record<'photo' | 'seal' | 'title' | 'from' | 'price' | 'qr' | 'footer', Box>
> = {
  feed: {
    photo: [40, 40, 1000, 600],
    seal: [60, 60, 280, 100],
    title: [60, 670, 960, 115],
    from: [60, 812, 680, 44],
    price: [60, 862, 680, 120],
    qr: [790, 800, 230, 230],
    footer: [60, 1012, 700, 40],
  },
  stories: {
    photo: [40, 120, 1000, 1000],
    seal: [60, 140, 320, 120],
    title: [60, 1170, 960, 170],
    from: [60, 1390, 960, 50],
    price: [60, 1450, 960, 140],
    qr: [415, 1596, 250, 250],
    footer: [60, 1872, 960, 40],
  },
};

/**
 * Cartão da oferta (#177). Nada é guardado: a URL leva os dados assinados e o PNG é desenhado quando alguém a abre,
 * então não há arquivo para apagar nem tabela. Só o servidor assina; o cliente não escolhe preço nem imagem.
 */
@Injectable()
export class OfferCardService {
  private readonly logger = new Logger(OfferCardService.name);
  private readonly secret: string;
  private readonly apiBase: string;

  constructor(
    config: ConfigService,
    @Inject(CANVAS_RENDERER) private readonly renderer: CanvasRenderer,
  ) {
    // Obrigatório em produção; fora dela, um segredo por processo (mesma regra das exportações).
    this.secret = config.get<string>('CANVAS_UPLOAD_URL_SECRET') ?? randomBytes(32).toString('hex');
    this.apiBase = (config.get<string>('API_BASE_URL') ?? '').replace(/\/+$/, '');
  }

  // shortcut: cada abertura desenha de novo; guardar o PNG se o tráfego desta rota pesar na CPU.

  /** Desenha uma vez para saber se dá certo e devolve a URL assinada. Nulo: o post segue sem o cartão. */
  async create(data: OfferCardData, from: Date = new Date()): Promise<string | null> {
    // Os canais só buscam imagem por https.
    if (!this.apiBase.startsWith('https://')) return null;
    const max = TITLE_MAX[data.format];
    const title =
      data.title.length > max ? `${data.title.slice(0, max - 1).trimEnd()}…` : data.title;
    const card = { ...data, title };
    try {
      await this.draw(card);
    } catch (error) {
      this.logger.warn(`Cartão não desenhado: ${(error as Error).message}`);
      return null;
    }
    const payload = Buffer.from(
      JSON.stringify({ ...card, expires: from.getTime() + LINK_TTL_MS }),
    ).toString('base64url');
    return `${this.apiBase}/api/v1/offer-cards?d=${payload}&s=${this.sign(payload)}`;
  }

  async open(payload: unknown, signature: unknown): Promise<Buffer> {
    const notFound = new NotFoundException('Cartão não encontrado ou expirado');
    if (typeof payload !== 'string' || typeof signature !== 'string') throw notFound;
    if (!timingSafeStringEqual(this.sign(payload), signature)) throw notFound;
    const card = JSON.parse(Buffer.from(payload, 'base64url').toString()) as OfferCardData & {
      expires: number;
    };
    if (card.expires <= Date.now()) throw notFound;
    try {
      return await this.draw(card);
    } catch {
      throw notFound;
    }
  }

  private sign(payload: string): string {
    // Prefixo de domínio: o segredo também assina links de upload e de exportação.
    return createHmac('sha256', this.secret).update(`card.${payload}`).digest('hex');
  }

  private async draw(card: OfferCardData): Promise<Buffer> {
    const [photo, qr] = await Promise.all([
      this.download(card.imageUrl),
      QRCode.toBuffer(card.link, { width: 260, margin: 2 }),
    ]);
    const boxes = LAYOUT[card.format];
    const colors = COLORS[card.theme];
    const layers: Array<Record<string, unknown>> = [];
    const add = (type: string, [x, y, width, height]: Box, extra: Record<string, unknown>) =>
      layers.push({ type, x, y, width, height, zIndex: layers.length, ...extra });
    const text = (box: Box, value: string, fontSize: number, color: string, align = 'left') =>
      add('text', box, { text: value, fontSize, color, align, fontFamily: 'Inter' });

    // Camada `logo` = imagem inteira, sem cortar o produto.
    add('logo', boxes.photo, { uploadId: 'photo' });
    const { price, originalPrice } = card;
    if (originalPrice !== null && originalPrice > price) {
      add('price_badge', boxes.seal, {
        text: `${Math.round((1 - price / originalPrice) * 100)}% OFF`,
        fontSize: 60,
        ...SEAL,
      });
      // Centralizado como o preço logo abaixo.
      text(boxes.from, `De ${formatBRL(originalPrice)}`, 36, colors.muted, 'center');
    }
    text(boxes.title, card.title, 48, colors.text);
    add('price_badge', boxes.price, {
      text: formatBRL(price),
      fontSize: 90,
      backgroundColor: colors.background,
      textColor: colors.text,
      fontFamily: 'Inter',
    });
    add('logo', boxes.qr, { uploadId: 'qr' });
    const footer = ['link de afiliado', card.handle].filter(Boolean).join(' · ');
    text(boxes.footer, footer, 28, colors.muted);

    return this.renderer.render({
      document: { ...CANVAS_FORMATS[card.format], layers },
      images: new Map([
        ['photo', photo],
        ['qr', qr],
      ]),
      background: colors.background,
    });
  }

  private async download(imageUrl: string): Promise<Buffer> {
    const url = new URL(imageUrl);
    const allowed = IMAGE_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
    if (url.protocol !== 'https:' || !allowed) throw new Error('imagem fora das lojas aceitas');
    // Não segue redirect e valida o IP na conexão (safe-fetch).
    const response = await egressTransport.fetch(url, {
      maxBytes: IMAGE_MAX_BYTES,
      deadlineMs: IMAGE_DEADLINE_MS,
    });
    if (!response.ok) throw new Error(`imagem respondeu ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  }
}
