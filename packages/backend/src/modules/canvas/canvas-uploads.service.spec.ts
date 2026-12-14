import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Readable } from 'stream';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CanvasStorage } from './canvas-storage';
import { CanvasUploadsService } from './canvas-uploads.service';
import { CANVAS_MAX_UPLOADS_PER_USER } from './canvas.constants';
import { signUpload } from './utils/signed-url.util';
import { collectUploadIds } from './canvas-document.validator';

const SECRET = 'k'.repeat(32);
const ID = '00000000-0000-4000-8000-000000000001';

/** PNG mínimo com estrutura válida (IHDR + IDAT + IEND) e as dimensões pedidas. */
function png(w: number, h: number): Buffer {
  const chunk = (type: string, data: Buffer): Buffer => {
    const b = Buffer.alloc(12 + data.length);
    b.writeUInt32BE(data.length, 0);
    b.write(type, 4, 'ascii');
    data.copy(b, 8);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', Buffer.from([1, 2, 3])),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** JPEG mínimo com estrutura aceita por detectImageType: SOI, SOF0, SOS, dados e EOI. */
function jpeg(w: number, h: number): Buffer {
  const sof = Buffer.alloc(19);
  sof.set([0xff, 0xc0, 0x00, 0x11, 0x08]);
  sof.writeUInt16BE(h, 5);
  sof.writeUInt16BE(w, 7);
  const sos = Buffer.from([0xff, 0xda, 0x00, 0x04, 0x00, 0x00]);
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]),
    sof,
    sos,
    Buffer.from([0x12, 0x34]),
    Buffer.from([0xff, 0xd9]),
  ]);
}

/** WebP estendido (VP8X) com tamanho RIFF coerente. */
function webpX(w: number, h: number): Buffer {
  const body = Buffer.alloc(10);
  body.writeUIntLE(w - 1, 4, 3);
  body.writeUIntLE(h - 1, 7, 3);
  const b = Buffer.alloc(20 + body.length);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WEBP', 8, 'ascii');
  b.write('VP8X', 12, 'ascii');
  b.writeUInt32LE(body.length, 16);
  body.copy(b, 20);
  return b;
}

describe('CanvasUploadsService', () => {
  let db: {
    canvasUpload: Record<'count' | 'create' | 'findFirst' | 'findUnique' | 'deleteMany', jest.Mock>;
    $queryRaw: jest.Mock;
    $executeRaw: jest.Mock;
    $transaction: jest.Mock;
  };
  let storage: jest.Mocked<CanvasStorage>;
  let service: CanvasUploadsService;

  beforeEach(() => {
    db = {
      canvasUpload: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockResolvedValue({}),
        findFirst: jest.fn().mockResolvedValue({ storageKey: `${ID}.png`, id: ID }),
        findUnique: jest
          .fn()
          .mockResolvedValue({ storageKey: `${ID}.png`, mimeType: 'image/png', sizeBytes: 3 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      $transaction: jest.fn(),
    };
    db.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(db));
    storage = {
      put: jest.fn().mockResolvedValue(undefined),
      stream: jest.fn().mockResolvedValue(Readable.from(['x'])),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    const config = { get: (k: string) => (k === 'CANVAS_UPLOAD_URL_SECRET' ? SECRET : undefined) };
    service = new CanvasUploadsService(
      db as unknown as PrismaService,
      storage,
      config as unknown as ConfigService,
    );
  });

  describe('create', () => {
    it('PNG válido: grava arquivo e linha com o userId do token e devolve URL assinada', async () => {
      const res = await service.create('A', png(800, 600));
      expect(res).toMatchObject({ mimeType: 'image/png', width: 800, height: 600 });
      expect(res.url).toContain(`/canvas/uploads/${res.id}/file?expires=`);
      expect(storage.put).toHaveBeenCalledWith(`${res.id}.png`, expect.any(Buffer));
      const { data } = db.canvasUpload.create.mock.calls[0][0] as { data: Record<string, unknown> };
      expect(data).toMatchObject({ userId: 'A', storageKey: `${res.id}.png` });
      expect(data.rightsConfirmedAt).toBeInstanceOf(Date);
    });

    it('JPEG válido: grava como .jpg com as dimensões do SOF', async () => {
      const res = await service.create('A', jpeg(1200, 900));
      expect(res).toMatchObject({ mimeType: 'image/jpeg', width: 1200, height: 900 });
      expect(storage.put).toHaveBeenCalledWith(`${res.id}.jpg`, expect.any(Buffer));
      expect(db.canvasUpload.create).toHaveBeenCalledTimes(1);
    });

    it('WebP válido (VP8X): grava como .webp com as dimensões do cabeçalho', async () => {
      const res = await service.create('A', webpX(640, 480));
      expect(res).toMatchObject({ mimeType: 'image/webp', width: 640, height: 480 });
      expect(storage.put).toHaveBeenCalledWith(`${res.id}.webp`, expect.any(Buffer));
    });

    it('PNG com HTML depois do IEND (polyglot): recusado, nada gravado', async () => {
      const bad = Buffer.concat([png(10, 10), Buffer.from('<script>alert(1)</script>')]);
      await expect(service.create('A', bad)).rejects.toBeInstanceOf(BadRequestException);
      expect(storage.put).not.toHaveBeenCalled();
    });

    it('JPEG com SOF de 0x0: 400 e nada gravado', async () => {
      await expect(service.create('A', jpeg(0, 0))).rejects.toBeInstanceOf(BadRequestException);
      expect(storage.put).not.toHaveBeenCalled();
    });

    it.each([
      [
        'SVG com script',
        Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
      ],
      ['texto puro', Buffer.from('olá mundo')],
      ['HTML com extensão de imagem', Buffer.from('<html><body>x</body></html>')],
    ])('%s: 400 e nada gravado', async (_n, buf) => {
      await expect(service.create('A', buf)).rejects.toBeInstanceOf(BadRequestException);
      expect(storage.put).not.toHaveBeenCalled();
      expect(db.canvasUpload.create).not.toHaveBeenCalled();
    });

    it('5000x4000: 400 e nada gravado', async () => {
      await expect(service.create('A', png(5000, 4000))).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(storage.put).not.toHaveBeenCalled();
    });

    it('teto por usuário: trava na transação, 403 CANVAS_UPLOAD_LIMIT e apaga o arquivo', async () => {
      db.canvasUpload.count.mockResolvedValue(CANVAS_MAX_UPLOADS_PER_USER);
      await expect(service.create('A', png(10, 10))).rejects.toMatchObject({
        response: { code: 'CANVAS_UPLOAD_LIMIT' },
      });
      expect(db.$executeRaw).toHaveBeenCalledTimes(1);
      expect(db.canvasUpload.create).not.toHaveBeenCalled();
      expect(storage.delete).toHaveBeenCalledTimes(1);
    });

    it('put falha: apaga a chave, exceto EEXIST', async () => {
      storage.put.mockRejectedValueOnce(new Error('disk'));
      await expect(service.create('A', png(10, 10))).rejects.toThrow('disk');
      expect(storage.delete).toHaveBeenCalledTimes(1);
      storage.delete.mockClear();
      storage.put.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'EEXIST' }));
      await expect(service.create('A', png(10, 10))).rejects.toThrow('x');
      expect(storage.delete).not.toHaveBeenCalled();
    });

    it('falha no insert apaga o arquivo', async () => {
      db.canvasUpload.create.mockRejectedValue(new Error('db'));
      await expect(service.create('A', png(10, 10))).rejects.toThrow('db');
      expect(storage.delete).toHaveBeenCalledTimes(1);
    });
  });

  describe('getUrl', () => {
    it('dono recebe a URL; outro usuário: 404', async () => {
      await expect(service.getUrl('A', ID)).resolves.toHaveProperty('url');
      expect(db.canvasUpload.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: ID, userId: 'A' } }),
      );
      db.canvasUpload.findFirst.mockResolvedValue(null);
      await expect(service.getUrl('B', ID)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('openFile', () => {
    const exp = () => Math.floor(Date.now() / 1000) + 300;

    it('assinatura válida entrega o arquivo', async () => {
      const e = exp();
      const f = await service.openFile(ID, String(e), signUpload(SECRET, ID, e));
      expect(f).toMatchObject({ mimeType: 'image/png', extension: 'png' });
    });

    it('inválida/vencida/sem assinatura: mesmo 403, sem tocar banco nem disco', async () => {
      const e = exp();
      const sig = signUpload(SECRET, ID, e);
      const bad: Array<[string, unknown, unknown]> = [
        [ID, String(e + 1), sig],
        [
          ID,
          String(Math.floor(Date.now() / 1000) - 5),
          signUpload(SECRET, ID, Math.floor(Date.now() / 1000) - 5),
        ],
        [ID, undefined, undefined],
        ['00000000-0000-4000-8000-000000000002', String(e), sig],
      ];
      for (const [id, ex, s] of bad) {
        await expect(service.openFile(id, ex, s)).rejects.toMatchObject({
          message: 'Link inválido ou expirado',
        });
        await expect(service.openFile(id, ex, s)).rejects.toBeInstanceOf(ForbiddenException);
      }
      expect(db.canvasUpload.findUnique).not.toHaveBeenCalled();
      expect(storage.stream).not.toHaveBeenCalled();
    });

    it('upload inexistente com assinatura válida: o mesmo 403', async () => {
      db.canvasUpload.findUnique.mockResolvedValue(null);
      const e = exp();
      await expect(
        service.openFile(ID, String(e), signUpload(SECRET, ID, e)),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('remove', () => {
    it('de outro usuário: 404 e nada apagado', async () => {
      db.canvasUpload.findFirst.mockResolvedValue(null);
      await expect(service.remove('B', ID)).rejects.toBeInstanceOf(NotFoundException);
      expect(storage.delete).not.toHaveBeenCalled();
    });

    it('em uso: 409 CANVAS_UPLOAD_IN_USE e nada apagado', async () => {
      db.$queryRaw.mockResolvedValue([{ id: 'd1' }]);
      await expect(service.remove('A', ID)).rejects.toBeInstanceOf(ConflictException);
      await expect(service.remove('A', ID)).rejects.toMatchObject({
        response: { code: 'CANVAS_UPLOAD_IN_USE' },
      });
      expect(db.canvasUpload.deleteMany).not.toHaveBeenCalled();
      expect(storage.delete).not.toHaveBeenCalled();
    });

    it('toma a trava do usuário antes de conferir o uso e de apagar, na mesma transação', async () => {
      await service.remove('A', ID);
      expect(db.$transaction).toHaveBeenCalledTimes(1);
      const lock = db.$executeRaw.mock.invocationCallOrder[0];
      expect(lock).toBeLessThan(db.$queryRaw.mock.invocationCallOrder[0]);
      expect(lock).toBeLessThan(db.canvasUpload.deleteMany.mock.invocationCallOrder[0]);
    });

    it('livre: apaga a linha e depois o arquivo', async () => {
      await service.remove('A', ID);
      expect(db.canvasUpload.deleteMany).toHaveBeenCalledWith({ where: { id: ID, userId: 'A' } });
      expect(storage.delete).toHaveBeenCalledWith(`${ID}.png`);
    });

    it('falha ao apagar o arquivo não derruba a exclusão', async () => {
      storage.delete.mockRejectedValue(new Error('disk'));
      await expect(service.remove('A', ID)).resolves.toBeUndefined();
    });
  });

  describe('assertOwnedUploadIds / collectUploadIds', () => {
    it('contagem diferente: 404; igual ou lista vazia: ok', async () => {
      db.canvasUpload.count.mockResolvedValue(1);
      await expect(
        service.assertOwnedUploadIds('B', [ID, ID, '00000000-0000-4000-8000-000000000003']),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.assertOwnedUploadIds('A', [ID, ID])).resolves.toBeUndefined();
      db.canvasUpload.count.mockClear();
      await service.assertOwnedUploadIds('A', []);
      expect(db.canvasUpload.count).not.toHaveBeenCalled();
    });

    it('coleta só image/logo, sem repetição', () => {
      expect(
        collectUploadIds({
          layers: [
            { type: 'image', uploadId: 'a' },
            { type: 'logo', uploadId: 'a' },
            { type: 'text', text: 'x' },
          ],
        }),
      ).toEqual(['a']);
      expect(collectUploadIds(null)).toEqual([]);
    });
  });
});
