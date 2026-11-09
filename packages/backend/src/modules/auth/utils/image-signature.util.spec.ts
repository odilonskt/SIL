import { detectImageType } from './image-signature.util';

const u32 = (n: number) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};

function pngChunk(type: string, data: Buffer = Buffer.alloc(0)) {
  // CRC não é conferido pela validação estrutural; zeros bastam.
  return Buffer.concat([u32(data.length), Buffer.from(type, 'ascii'), data, Buffer.alloc(4)]);
}

function makePng(extra: Buffer[] = []) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(1, 0);
  ihdr.writeUInt32BE(1, 4);
  ihdr[8] = 8;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    ...extra,
    pngChunk('IDAT', Buffer.from([1, 2, 3])),
    pngChunk('IEND'),
  ]);
}

function makeJpeg() {
  const app0 = Buffer.from([
    0xff,
    0xe0,
    0x00,
    0x10,
    ...Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0'),
  ]);
  const sof0 = Buffer.from([0xff, 0xc0, 0x00, 0x0b, 8, 0, 1, 0, 1, 1, 1, 0x11, 0]);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0]);
  const scan = Buffer.from([0x12, 0x34, 0xff, 0x00, 0x56]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    app0,
    sof0,
    sos,
    scan,
    Buffer.from([0xff, 0xd9]),
  ]);
}

function makeWebp(fourcc = 'VP8 ') {
  const payload = Buffer.alloc(10, 7);
  const chunk = Buffer.concat([Buffer.from(fourcc, 'ascii'), Buffer.from([10, 0, 0, 0]), payload]);
  const body = Buffer.concat([Buffer.from('WEBP', 'ascii'), chunk]);
  const size = Buffer.alloc(4);
  size.writeUInt32LE(body.length);
  return Buffer.concat([Buffer.from('RIFF', 'ascii'), size, body]);
}

describe('detectImageType (validação estrutural)', () => {
  it('aceita JPEG, PNG e WEBP completos', () => {
    expect(detectImageType(makeJpeg())).toBe('image/jpeg');
    expect(detectImageType(makePng())).toBe('image/png');
    expect(detectImageType(makeWebp('VP8 '))).toBe('image/webp');
    expect(detectImageType(makeWebp('VP8L'))).toBe('image/webp');
    expect(detectImageType(makeWebp('VP8X'))).toBe('image/webp');
  });

  it('aceita PNG com chunk ancilar e JPEG com padding de zeros no fim', () => {
    expect(detectImageType(makePng([pngChunk('tEXt', Buffer.from('a\0b'))]))).toBe('image/png');
    expect(detectImageType(Buffer.concat([makeJpeg(), Buffer.alloc(4)]))).toBe('image/jpeg');
  });

  describe('cabeçalho válido, conteúdo inválido', () => {
    it('JPEG: só a assinatura ou assinatura + lixo', () => {
      expect(detectImageType(Buffer.from([0xff, 0xd8, 0xff]))).toBeNull();
      expect(
        detectImageType(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(200, 0x41)])),
      ).toBeNull();
    });

    it('JPEG: truncado (sem EOI) ou sem SOF antes do SOS', () => {
      const jpeg = makeJpeg();
      expect(detectImageType(jpeg.subarray(0, jpeg.length - 2))).toBeNull();
      const noSof = Buffer.concat([
        Buffer.from([0xff, 0xd8]),
        Buffer.from([0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0]),
        Buffer.from([0x12, 0xff, 0xd9]),
      ]);
      expect(detectImageType(noSof)).toBeNull();
    });

    it('JPEG: comprimento de segmento fora do arquivo', () => {
      const broken = Buffer.concat([
        Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff]),
        Buffer.alloc(20),
        Buffer.from([0xff, 0xd9]),
      ]);
      expect(detectImageType(broken)).toBeNull();
    });

    it('PNG: só assinatura, sem IEND, ou IHDR ausente', () => {
      const png = makePng();
      expect(detectImageType(png.subarray(0, 8))).toBeNull();
      expect(detectImageType(png.subarray(0, png.length - 12))).toBeNull();
      expect(
        detectImageType(Buffer.concat([png.subarray(0, 8), Buffer.alloc(100, 0x41)])),
      ).toBeNull();
      const noIhdr = Buffer.concat([
        png.subarray(0, 8),
        pngChunk('IDAT', Buffer.from([1])),
        pngChunk('IEND'),
      ]);
      expect(detectImageType(noIhdr)).toBeNull();
    });

    it('PNG: dados depois do IEND', () => {
      expect(
        detectImageType(Buffer.concat([makePng(), Buffer.from('<script>alert(1)</script>')])),
      ).toBeNull();
    });

    it('WEBP: só RIFF....WEBP, tamanho RIFF incoerente ou chunk desconhecido', () => {
      expect(
        detectImageType(Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')])),
      ).toBeNull();
      expect(detectImageType(Buffer.concat([makeWebp(), Buffer.from('lixo')]))).toBeNull();
      expect(detectImageType(makeWebp('JUNK'))).toBeNull();
      const lying = makeWebp();
      lying.writeUInt32LE(0xffffff, 4);
      expect(detectImageType(lying)).toBeNull();
    });
  });

  it('formatos não suportados e buffers vazios dão null', () => {
    expect(detectImageType(Buffer.alloc(0))).toBeNull();
    expect(detectImageType(Buffer.from('GIF89a'))).toBeNull();
    expect(detectImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
  });
});
