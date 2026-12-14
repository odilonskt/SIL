import { createCanvas } from '@napi-rs/canvas';
import { CANVAS_EXPORT_ERROR_CODES } from './canvas.constants';
import { CanvasRenderError } from './canvas-renderer';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { NapiCanvasRenderer, registerCanvasFonts } from './napi-canvas-renderer';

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

async function darkPixels(
  png: Buffer,
  x: number,
  y: number,
  w: number,
  h: number,
  below = 200,
): Promise<number> {
  if (w <= 0 || h <= 0) return 0;
  const { loadImage } = await import('@napi-rs/canvas');
  const img = await loadImage(png);
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const data = ctx.getImageData(x, y, w, h).data;
  let dark = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] < below) dark++;
  return dark;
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

  it.each([
    ['baixo e largo (cabe na largura, não na altura)', 300, 20, 'R$ 9'],
    ['pequeno com texto longo', 50, 20, 'W'.repeat(12)],
  ])('selo %s: o texto não vaza para fora do selo', async (_c, width, height, text) => {
    const top = 40;
    const layers = [
      {
        ...base,
        id: 'p',
        type: 'price_badge',
        x: 0,
        y: top,
        width,
        height,
        text,
        backgroundColor: '#ffffff',
        textColor: '#000000',
        fontFamily: 'Roboto',
        fontSize: 400,
      },
    ];
    const png = await renderer.render({
      document: { width: 300, height: 100, layers },
      images: new Map(),
    });
    expect(await darkPixels(png, 0, 0, 300, top)).toBe(0);
    expect(await darkPixels(png, 0, top + height, 300, 100 - top - height)).toBe(0);
    expect(await darkPixels(png, width, 0, 300 - width, 100)).toBe(0);
    expect(await darkPixels(png, 0, top, width, height, 250)).toBeGreaterThan(0);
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

  it('família fora da lista (com aspas) não quebra: cai na fonte padrão e o PNG sai', async () => {
    const layers = [
      {
        ...base,
        id: 't',
        type: 'text',
        x: 0,
        y: 0,
        width: 80,
        height: 30,
        text: 'oi',
        fontFamily: 'Foo"; x',
        fontSize: 14,
        color: '#000000',
        align: 'left',
      },
    ];
    const png = await renderer.render({
      document: { width: 80, height: 30, layers },
      images: new Map(),
    });
    expect(png.subarray(0, 8).equals(PNG_MAGIC)).toBe(true);
  });

  it('texto enorme sem espaços termina rápido (teto de custo)', async () => {
    const layers = [
      {
        ...base,
        id: 't',
        type: 'text',
        x: 0,
        y: 0,
        width: 100,
        height: 40,
        text: 'W'.repeat(400_000),
        fontFamily: 'Inter',
        fontSize: 12,
        color: '#000000',
        align: 'left',
      },
    ];
    const started = Date.now();
    await renderer.render({ document: { width: 100, height: 40, layers }, images: new Map() });
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('biblioteca nativa que não carrega → RENDERER_UNAVAILABLE, sem derrubar nada', async () => {
    const broken = new NapiCanvasRenderer();
    (broken as unknown as { load: () => never }).load = () => {
      throw new CanvasRenderError(CANVAS_EXPORT_ERROR_CODES.rendererUnavailable);
    };
    await expect(
      broken.render({ document: { width: 10, height: 10, layers: [] }, images: new Map() }),
    ).rejects.toMatchObject({
      code: CANVAS_EXPORT_ERROR_CODES.rendererUnavailable,
    });
  });

  describe('registerCanvasFonts', () => {
    const stub = () => {
      const registerFromPath = jest.fn().mockReturnValue(true);
      return { registerFromPath, lib: { GlobalFonts: { registerFromPath } } as never };
    };

    it('pasta que não existe: 0 fontes, sem erro (a API segue e o texto usa a fonte padrão)', () => {
      expect(registerCanvasFonts(stub().lib, join(tmpdir(), 'nao-existe-canvas-fonts'))).toBe(0);
    });

    it('registra só famílias do produto, sob o nome exato da camada, e ignora o resto', () => {
      const dir = mkdtempSync(join(tmpdir(), 'canvas-fonts-'));
      try {
        for (const f of [
          'Inter-Bold.ttf',
          'OpenSans[wght].ttf',
          'Montserrat.otf',
          'Foo-Regular.ttf',
          'leia-me.txt',
        ]) {
          writeFileSync(join(dir, f), 'x');
        }
        const { registerFromPath, lib } = stub();
        expect(registerCanvasFonts(lib, dir)).toBe(3);
        const families = registerFromPath.mock.calls.map((c) => c[1]).sort();
        expect(families).toEqual(['Inter', 'Montserrat', 'Open Sans']);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
  });
});
