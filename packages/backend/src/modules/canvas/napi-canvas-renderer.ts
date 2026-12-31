import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type * as NapiCanvas from '@napi-rs/canvas';
import type { Image, SKRSContext2D } from '@napi-rs/canvas';
import { Injectable, Logger } from '@nestjs/common';
import { CANVAS_EXPORT_ERROR_CODES, CANVAS_FONTS } from './canvas.constants';
import { CanvasRenderer, CanvasRenderError, CanvasRenderInput } from './canvas-renderer';

type Layer = Record<string, unknown>;

/** Pasta das fontes OFL do produto (Inter, Roboto, Montserrat, Open Sans), copiadas no build. Só arquivos locais. */
export const CANVAS_FONTS_DIR = join(__dirname, 'fonts');
// Fontes da imagem (apk font-inter, font-liberation, ambas OFL): o pacote instala a Inter como "Inter Variable".
// Sem nenhuma fonte instalada o texto some do PNG.
const FALLBACK_FAMILY = '"Inter Variable", "Liberation Sans", sans-serif';
const BACKGROUND_WHITE = '#ffffff';

const compact = (v: string): string => v.toLowerCase().replace(/[^a-z0-9]/g, '');

let fontsRegistered = false;
/**
 * Registra uma vez as fontes locais. O nome do arquivo começa pela família sem espaços (`Inter-Bold.ttf`,
 * `OpenSans[wght].ttf`); só entram famílias de `CANVAS_FONTS`, sob o nome exato que a camada pede. Devolve quantas.
 */
export function registerCanvasFonts(
  lib: typeof NapiCanvas,
  dir: string = CANVAS_FONTS_DIR,
): number {
  if (fontsRegistered || !existsSync(dir)) return 0;
  let count = 0;
  for (const file of readdirSync(dir)) {
    if (!/\.(ttf|otf)$/i.test(file)) continue;
    const name = compact(file);
    const family = CANVAS_FONTS.find((f) => name.startsWith(compact(f)));
    if (family && lib.GlobalFonts.registerFromPath(join(dir, file), family)) count++;
  }
  fontsRegistered = count > 0;
  return count;
}

/** Teto de texto desenhado por camada: o validador já limita, isto garante o custo mesmo se ele mudar. */
const MAX_TEXT_CHARS = 5000;

const num = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/**
 * Renderizador real do PNG (BR-CANV-013). Só desenha o que o validador já aceitou: imagem, logo, texto e selo de preço.
 * Nunca busca URL: as imagens chegam como bytes do próprio usuário. Fundo branco (o documento não tem fundo).
 */
@Injectable()
export class NapiCanvasRenderer implements CanvasRenderer {
  private readonly logger = new Logger(NapiCanvasRenderer.name);
  private lib?: typeof NapiCanvas;
  private warnedNoFonts = false;

  /** Carrega a biblioteca nativa só no primeiro desenho: se ela não carregar nesta plataforma, falha o pedido, não o boot. */
  private load(): typeof NapiCanvas {
    if (this.lib) return this.lib;
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      this.lib = require('@napi-rs/canvas') as typeof NapiCanvas;
    } catch {
      this.logger.error('Biblioteca de desenho (@napi-rs/canvas) não carregou nesta plataforma');
      throw new CanvasRenderError(CANVAS_EXPORT_ERROR_CODES.rendererUnavailable);
    }
    if (registerCanvasFonts(this.lib) === 0 && !this.warnedNoFonts) {
      this.warnedNoFonts = true;
      this.logger.warn(
        'Nenhuma fonte do canvas encontrada em canvas/fonts: o texto usa a fonte padrão do sistema',
      );
    }
    return this.lib;
  }

  async render(input: CanvasRenderInput): Promise<Buffer> {
    const lib = this.load();
    const { width, height } = input.document;
    try {
      const canvas = lib.createCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = input.background ?? BACKGROUND_WHITE;
      ctx.fillRect(0, 0, width, height);

      const layers = [...input.document.layers].sort((a, b) => num(a.zIndex) - num(b.zIndex));
      for (const layer of layers) await this.drawLayer(lib, ctx, layer, input.images);
      return await canvas.encode('png');
    } catch (err) {
      if (err instanceof CanvasRenderError) throw err;
      throw new CanvasRenderError(CANVAS_EXPORT_ERROR_CODES.renderFailed);
    }
  }

  private async drawLayer(
    lib: typeof NapiCanvas,
    ctx: SKRSContext2D,
    layer: Layer,
    images: ReadonlyMap<string, Buffer>,
  ): Promise<void> {
    const x = num(layer.x);
    const y = num(layer.y);
    const w = num(layer.width);
    const h = num(layer.height);
    ctx.save();
    try {
      ctx.globalAlpha = Math.min(1, Math.max(0, num(layer.opacity, 1)));
      ctx.translate(x + w / 2, y + h / 2);
      ctx.rotate((num(layer.rotation) * Math.PI) / 180);
      ctx.translate(-w / 2, -h / 2);
      switch (layer.type) {
        case 'image':
          await this.drawImage(lib, ctx, layer, images, w, h, 'cover');
          break;
        case 'logo':
          await this.drawImage(lib, ctx, layer, images, w, h, 'contain');
          break;
        case 'text':
          this.drawText(ctx, layer, w, h);
          break;
        case 'price_badge':
          this.drawBadge(ctx, layer, w, h);
          break;
        default:
          throw new CanvasRenderError(CANVAS_EXPORT_ERROR_CODES.documentInvalid);
      }
    } finally {
      ctx.restore();
    }
  }

  private async drawImage(
    lib: typeof NapiCanvas,
    ctx: SKRSContext2D,
    layer: Layer,
    images: ReadonlyMap<string, Buffer>,
    w: number,
    h: number,
    fit: 'cover' | 'contain',
  ): Promise<void> {
    const bytes = images.get(str(layer.uploadId));
    if (!bytes) throw new CanvasRenderError(CANVAS_EXPORT_ERROR_CODES.imageMissing);
    let img: Image;
    try {
      img = await lib.loadImage(bytes);
    } catch {
      throw new CanvasRenderError(CANVAS_EXPORT_ERROR_CODES.renderFailed);
    }
    const scale =
      fit === 'cover'
        ? Math.max(w / img.width, h / img.height)
        : Math.min(w / img.width, h / img.height);
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }

  private font(layer: Layer, size: number, bold = false): string {
    // Só famílias do produto: qualquer outro valor (inclusive com aspas) cai na fonte padrão em vez de quebrar a declaração.
    const asked = str(layer.fontFamily);
    const family = CANVAS_FONTS.find((f) => f === asked);
    // A família pedida e a versão variável dela (nome com que o pacote do sistema instala, ex. "Inter Variable").
    const askedFamilies = family ? `"${family}", "${family} Variable", ` : '';
    return `${bold ? 'bold ' : ''}${size}px ${askedFamilies}${FALLBACK_FAMILY}`;
  }

  /** Quebra por palavras na largura da caixa; palavra maior que a linha é cortada por caractere. */
  private wrap(ctx: SKRSContext2D, text: string, maxWidth: number, maxLines: number): string[] {
    const lines: string[] = [];
    for (const paragraph of text.slice(0, MAX_TEXT_CHARS).split(/\r?\n/)) {
      if (lines.length >= maxLines) break;
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const attempt = line ? `${line} ${word}` : word;
        if (ctx.measureText(attempt).width <= maxWidth) {
          line = attempt;
          continue;
        }
        if (line) lines.push(line);
        line = '';
        if (lines.length >= maxLines) return lines;
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
            if (lines.length >= maxLines) return lines;
            chunk = ch;
          } else chunk += ch;
        }
        line = chunk;
      }
      lines.push(line);
    }
    return lines;
  }

  private drawText(ctx: SKRSContext2D, layer: Layer, w: number, h: number): void {
    const size = num(layer.fontSize, 16);
    ctx.font = this.font(layer, size);
    ctx.fillStyle = str(layer.color) || '#000000';
    ctx.textBaseline = 'top';
    const align = layer.align === 'center' || layer.align === 'right' ? layer.align : 'left';
    ctx.textAlign = align;
    const originX = align === 'center' ? w / 2 : align === 'right' ? w : 0;
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    const lineHeight = size * 1.2;
    this.wrap(ctx, str(layer.text), w, Math.ceil(h / lineHeight) + 1).forEach((line, i) => {
      if (i * lineHeight < h) ctx.fillText(line, originX, i * lineHeight);
    });
  }

  private drawBadge(ctx: SKRSContext2D, layer: Layer, w: number, h: number): void {
    ctx.fillStyle = str(layer.backgroundColor) || '#000000';
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, Math.min(w, h) * 0.2);
    ctx.fill();
    // O texto encolhe até caber em uma linha dentro do selo, na largura e na altura (preço nunca é cortado).
    const text = str(layer.text).slice(0, MAX_TEXT_CHARS);
    const maxWidth = w * 0.9;
    let size = Math.max(1, Math.min(num(layer.fontSize, 16), h * 0.8));
    ctx.font = this.font(layer, size, true);
    for (let i = 0; i < 8; i++) {
      const width = ctx.measureText(text).width;
      if (width <= maxWidth || size <= 1) break;
      size = Math.max(1, Math.floor((size * maxWidth) / width));
      ctx.font = this.font(layer, size, true);
    }
    ctx.fillStyle = str(layer.textColor) || '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // maxWidth garante o limite mesmo no tamanho mínimo: o desenho comprime em vez de vazar do selo.
    ctx.fillText(text, w / 2, h / 2, maxWidth);
  }
}
