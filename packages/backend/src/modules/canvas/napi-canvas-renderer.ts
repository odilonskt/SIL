import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { GlobalFonts, createCanvas, loadImage } from '@napi-rs/canvas';
import type { Image, SKRSContext2D } from '@napi-rs/canvas';
import { Injectable } from '@nestjs/common';
import { CANVAS_EXPORT_ERROR_CODES } from './canvas.constants';
import { CanvasRenderer, CanvasRenderError, CanvasRenderInput } from './canvas-renderer';

type Layer = Record<string, unknown>;

/** Pasta das fontes OFL do produto (Inter, Roboto, Montserrat, Open Sans), copiadas no build. Só arquivos locais. */
export const CANVAS_FONTS_DIR = join(__dirname, 'fonts');
const FALLBACK_FAMILY = 'sans-serif';
const BACKGROUND_WHITE = '#ffffff';

let fontsRegistered = false;
/** Registra uma vez as fontes locais. Arquivo `Familia-Peso.ttf`: o nome antes do `-` é a família. */
export function registerCanvasFonts(dir: string = CANVAS_FONTS_DIR): number {
  if (fontsRegistered || !existsSync(dir)) return 0;
  fontsRegistered = true;
  let count = 0;
  for (const file of readdirSync(dir)) {
    if (!/\.(ttf|otf)$/i.test(file)) continue;
    if (
      GlobalFonts.registerFromPath(
        join(dir, file),
        file.split('-')[0].replace(/([a-z])([A-Z])/g, '$1 $2'),
      )
    )
      count++;
  }
  return count;
}

const num = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback;
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/**
 * Renderizador real do PNG (BR-CANV-013). Só desenha o que o validador já aceitou: imagem, logo, texto e selo de preço.
 * Nunca busca URL: as imagens chegam como bytes do próprio usuário. Fundo branco (o documento não tem fundo).
 */
@Injectable()
export class NapiCanvasRenderer implements CanvasRenderer {
  async render(input: CanvasRenderInput): Promise<Buffer> {
    registerCanvasFonts();
    const { width, height } = input.document;
    try {
      const canvas = createCanvas(width, height);
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = BACKGROUND_WHITE;
      ctx.fillRect(0, 0, width, height);

      const layers = [...input.document.layers].sort((a, b) => num(a.zIndex) - num(b.zIndex));
      for (const layer of layers) await this.drawLayer(ctx, layer, input.images);
      return await canvas.encode('png');
    } catch (err) {
      if (err instanceof CanvasRenderError) throw err;
      throw new CanvasRenderError(CANVAS_EXPORT_ERROR_CODES.renderFailed);
    }
  }

  private async drawLayer(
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
          await this.drawImage(ctx, layer, images, w, h, 'cover');
          break;
        case 'logo':
          await this.drawImage(ctx, layer, images, w, h, 'contain');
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
      img = await loadImage(bytes);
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
    const family = str(layer.fontFamily);
    return `${bold ? 'bold ' : ''}${size}px "${family}", ${FALLBACK_FAMILY}`;
  }

  /** Quebra por palavras na largura da caixa; palavra maior que a linha é cortada por caractere. */
  private wrap(ctx: SKRSContext2D, text: string, maxWidth: number): string[] {
    const lines: string[] = [];
    for (const paragraph of text.split(/\r?\n/)) {
      let line = '';
      for (const word of paragraph.split(/\s+/).filter(Boolean)) {
        const attempt = line ? `${line} ${word}` : word;
        if (ctx.measureText(attempt).width <= maxWidth) {
          line = attempt;
          continue;
        }
        if (line) lines.push(line);
        line = '';
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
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
    this.wrap(ctx, str(layer.text), w).forEach((line, i) => {
      if (i * lineHeight < h) ctx.fillText(line, originX, i * lineHeight);
    });
  }

  private drawBadge(ctx: SKRSContext2D, layer: Layer, w: number, h: number): void {
    ctx.fillStyle = str(layer.backgroundColor) || '#000000';
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, Math.min(w, h) * 0.2);
    ctx.fill();
    // O texto encolhe até caber em uma linha dentro do selo (preço nunca é cortado).
    let size = num(layer.fontSize, 16);
    ctx.font = this.font(layer, size, true);
    const text = str(layer.text);
    while (size > 6 && ctx.measureText(text).width > w * 0.9) {
      size -= 1;
      ctx.font = this.font(layer, size, true);
    }
    ctx.fillStyle = str(layer.textColor) || '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2);
  }
}
