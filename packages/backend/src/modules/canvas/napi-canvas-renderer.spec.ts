import { createCanvas } from '@napi-rs/canvas';
import { CANVAS_EXPORT_ERROR_CODES } from './canvas.constants';
import { CanvasRenderError } from './canvas-renderer';
import { NapiCanvasRenderer } from './napi-canvas-renderer';

const base = { rotation: 0, opacity: 1, zIndex: 0, aiGenerated: false };
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function pixelPng(color: string, size = 8): Buffer {
  const c = createCanvas(size, size);
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, size, size);
  return c.toBuffer('image/png');
}

async function pixelAt(png: Buffer, x: number, y: number): Promise<number[]> {
  const { loadImage } = await import('@napi-rs/canvas');
  const img = await loadImage(png);
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  return Array.from(ctx.getImageData(x, y, 1, 1).data);
}

describe('NapiCanvasRenderer (BR-CANV-013)', () => {
  const renderer = new NapiCanvasRenderer();

  it('gera um PNG de verdade na dimensão do documento, com fundo branco', async () => {
    const png = await renderer.render({
      document: { width: 120, height: 80, layers: [] },
      images: new Map(),
    });
    expect(png.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
    const { loadImage } = await import('@napi-rs/canvas');
    const img = await loadImage(png);
    expect([img.width, img.height]).toEqual([120, 80]);
    expect(await pixelAt(png, 5, 5)).toEqual([255, 255, 255, 255]);
  });

  it('desenha imagem do próprio usuário (bytes) e respeita a ordem por zIndex', async () => {
    const red = pixelPng('#ff0000');
    const blue = pixelPng('#0000ff');
    const layers = [
      {
        ...base,
        id: 'a',
        type: 'image',
        x: 0,
        y: 0,
        width: 50,
        height: 50,
        zIndex: 2,
        uploadId: 'blue',
      },
      {
        ...base,
        id: 'b',
        type: 'image',
        x: 0,
        y: 0,
        width: 50,
        height: 50,
        zIndex: 1,
        uploadId: 'red',
      },
    ];
    const png = await renderer.render({
      document: { width: 50, height: 50, layers },
      images: new Map([
        ['red', red],
        ['blue', blue],
      ]),
    });
    expect(await pixelAt(png, 25, 25)).toEqual([0, 0, 255, 255]);
  });

  it('selo de preço pinta o fundo da caixa', async () => {
    const layers = [
      {
        ...base,
        id: 'p',
        type: 'price_badge',
        x: 0,
        y: 0,
        width: 100,
        height: 60,
        text: 'R$ 9',
        backgroundColor: '#00ff00',
        textColor: '#000000',
        fontFamily: 'Inter',
        fontSize: 20,
      },
    ];
    const png = await renderer.render({
      document: { width: 100, height: 60, layers },
      images: new Map(),
    });
    expect(await pixelAt(png, 50, 3)).toEqual([0, 255, 0, 255]);
  });

  it('opacidade 0 não deixa marca', async () => {
    const layers = [
      {
        ...base,
        id: 'i',
        type: 'image',
        x: 0,
        y: 0,
        width: 20,
        height: 20,
        opacity: 0,
        uploadId: 'r',
      },
    ];
    const png = await renderer.render({
      document: { width: 20, height: 20, layers },
      images: new Map([['r', pixelPng('#ff0000')]]),
    });
    expect(await pixelAt(png, 10, 10)).toEqual([255, 255, 255, 255]);
  });

  it('texto com palavra gigante e quebras não derruba o desenho', async () => {
    const layers = [
      {
        ...base,
        id: 't',
        type: 'text',
        x: 0,
        y: 0,
        width: 60,
        height: 40,
        text: `${'W'.repeat(200)}\n\nfim`,
        fontFamily: 'Roboto',
        fontSize: 12,
        color: '#000000',
        align: 'center',
      },
    ];
    const png = await renderer.render({
      document: { width: 60, height: 40, layers },
      images: new Map(),
    });
    expect(png.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
  });

  it('imagem que não veio nos bytes → IMAGE_MISSING (falha prevista, sem URL)', async () => {
    const layers = [
      {
        ...base,
        id: 'i',
        type: 'image',
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        uploadId: 'nao-existe',
      },
    ];
    await expect(
      renderer.render({ document: { width: 10, height: 10, layers }, images: new Map() }),
    ).rejects.toMatchObject({
      code: CANVAS_EXPORT_ERROR_CODES.imageMissing,
    });
  });

  it('bytes que não são imagem → RENDER_FAILED com código fixo (sem vazar a mensagem do erro)', async () => {
    const layers = [
      { ...base, id: 'i', type: 'logo', x: 0, y: 0, width: 10, height: 10, uploadId: 'x' },
    ];
    const err = await renderer
      .render({
        document: { width: 10, height: 10, layers },
        images: new Map([['x', Buffer.from('nao sou imagem')]]),
      })
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CanvasRenderError);
    expect((err as CanvasRenderError).code).toBe(CANVAS_EXPORT_ERROR_CODES.renderFailed);
  });

  it('tipo de camada desconhecido → documento inválido', async () => {
    const layers = [{ ...base, id: 'z', type: 'svg', x: 0, y: 0, width: 10, height: 10 }];
    await expect(
      renderer.render({ document: { width: 10, height: 10, layers }, images: new Map() }),
    ).rejects.toMatchObject({
      code: CANVAS_EXPORT_ERROR_CODES.documentInvalid,
    });
  });
});
