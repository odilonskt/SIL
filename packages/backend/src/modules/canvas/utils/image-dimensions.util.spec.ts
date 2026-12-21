import { readImageDimensions } from './image-dimensions.util';

// Guarda contra algoritmo quadr�tico (levaria dezenas de segundos). O limite � folgado de prop�sito: o `test:cov` do CI
// roda com instrumenta��o e j� passou de 1 s (1210 ms) num runner carregado.
const MAX_MS = 5000;

function pngBuffer(w: number, h: number): Buffer {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

function jpegBuffer(w: number, h: number): Buffer {
  const app = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]);
  const sof = Buffer.alloc(19);
  sof.set([0xff, 0xc0, 0x00, 0x11, 0x08]);
  sof.writeUInt16BE(h, 5);
  sof.writeUInt16BE(w, 7);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app, sof]);
}

function webp(chunk: string, body: Buffer): Buffer {
  const b = Buffer.alloc(20 + body.length);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WEBP', 8, 'ascii');
  b.write(chunk, 12, 'ascii');
  b.writeUInt32LE(body.length, 16);
  body.copy(b, 20);
  return b;
}

describe('readImageDimensions', () => {
  it('PNG (IHDR)', () =>
    expect(readImageDimensions(pngBuffer(800, 600))).toEqual({ width: 800, height: 600 }));

  it('JPEG (SOF depois de APP0)', () =>
    expect(readImageDimensions(jpegBuffer(1200, 900))).toEqual({ width: 1200, height: 900 }));

  it('WebP VP8 (lossy)', () => {
    const body = Buffer.alloc(10);
    body.set([0, 0, 0, 0x9d, 0x01, 0x2a]);
    body.writeUInt16LE(640, 6);
    body.writeUInt16LE(480, 8);
    expect(readImageDimensions(webp('VP8 ', body))).toEqual({ width: 640, height: 480 });
  });

  it('WebP VP8L (lossless)', () => {
    const body = Buffer.alloc(5);
    body[0] = 0x2f;
    body.writeUInt32LE((300 - 1) | ((200 - 1) << 14), 1);
    expect(readImageDimensions(webp('VP8L', body))).toEqual({ width: 300, height: 200 });
  });

  it('WebP VP8X (estendido)', () => {
    const body = Buffer.alloc(10);
    body.writeUIntLE(5000 - 1, 4, 3);
    body.writeUIntLE(4000 - 1, 7, 3);
    expect(readImageDimensions(webp('VP8X', body))).toEqual({ width: 5000, height: 4000 });
  });

  it('truncados e lixo: null', () => {
    expect(readImageDimensions(pngBuffer(1, 1).subarray(0, 20))).toBeNull();
    expect(readImageDimensions(jpegBuffer(1, 1).subarray(0, 12))).toBeNull();
    expect(readImageDimensions(webp('VP8X', Buffer.alloc(10)).subarray(0, 24))).toBeNull();
    expect(readImageDimensions(Buffer.from('<svg></svg>'))).toBeNull();
  });

  describe('entradas hostis', () => {
    it('inteiros enormes no PNG voltam como números (o limite é do chamador, sem exceção)', () => {
      expect(readImageDimensions(pngBuffer(0xffffffff, 0xffffffff))).toEqual({
        width: 0xffffffff,
        height: 0xffffffff,
      });
    });

    it('JPEG com SOF curto demais (length < 8): null', () => {
      const b = jpegBuffer(10, 10);
      b.writeUInt16BE(2, 2 + 6); // length do SOF = 2
      expect(readImageDimensions(b)).toBeNull();
    });

    it('JPEG com milhões de bytes de preenchimento 0xFF e segmentos vazios: termina rápido e sem exceção', () => {
      const fill = Buffer.alloc(5_000_000, 0xff);
      const empties = Buffer.alloc(5_000_000);
      for (let i = 0; i < empties.length; i += 2) empties.writeUInt16BE(0xffe1, i);
      for (const body of [fill, empties]) {
        const start = Date.now();
        readImageDimensions(Buffer.concat([Buffer.from([0xff, 0xd8]), body]));
        expect(Date.now() - start).toBeLessThan(MAX_MS);
      }
    });

    it('JPEG com segmentos de length 2 em sequência: linear e null', () => {
      const seg = Buffer.from([0xff, 0xe1, 0x00, 0x02]);
      const b = Buffer.concat([
        Buffer.from([0xff, 0xd8]),
        ...Array.from({ length: 200_000 }, () => seg),
      ]);
      const start = Date.now();
      expect(readImageDimensions(b)).toBeNull();
      expect(Date.now() - start).toBeLessThan(MAX_MS);
    });

    it('JPEG com length maior que o arquivo ou terminando no meio do marcador: null', () => {
      expect(
        readImageDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff, 0x00])),
      ).toBeNull();
      expect(readImageDimensions(Buffer.from([0xff, 0xd8, 0xff]))).toBeNull();
      expect(readImageDimensions(Buffer.from([0xff, 0xd8, 0x00, 0x00, 0x00]))).toBeNull();
    });

    it('WebP com chunk desconhecido, VP8 sem start code e VP8L sem assinatura: null', () => {
      expect(readImageDimensions(webp('ALPH', Buffer.alloc(20)))).toBeNull();
      expect(readImageDimensions(webp('VP8 ', Buffer.alloc(10)))).toBeNull();
      expect(readImageDimensions(webp('VP8L', Buffer.alloc(5)))).toBeNull();
    });

    it('todo prefixo de PNG, JPEG e WebP válidos e bytes aleatórios: nunca lança', () => {
      const body = Buffer.alloc(10);
      body.writeUIntLE(99, 4, 3);
      const samples = [pngBuffer(10, 10), jpegBuffer(10, 10), webp('VP8X', body)];
      for (const full of samples) {
        for (let n = 0; n <= full.length; n++) {
          expect(() => readImageDimensions(full.subarray(0, n))).not.toThrow();
        }
      }
      let seed = 1;
      const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) & 0xff;
      for (let i = 0; i < 2000; i++) {
        const buf = Buffer.from(Array.from({ length: 1 + (i % 80) }, rnd));
        const head = samples[i % 3].subarray(0, 4 + (i % 8));
        expect(() => readImageDimensions(Buffer.concat([head, buf]))).not.toThrow();
      }
    });
  });
});
