import {
  ForbiddenException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { readFileSync } from 'fs';
import { join } from 'path';
import { Readable } from 'stream';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CanvasExportQueueService } from './canvas-export-queue.service';
import { CanvasExportsService } from './canvas-exports.service';
import { CanvasRenderer, CanvasRenderError } from './canvas-renderer';
import { CanvasStorage } from './canvas-storage';
import {
  CANVAS_EXPORT_ERROR_CODES as ERR,
  CANVAS_EXPORT_MAX_BYTES,
  CANVAS_EXPORT_MAX_PENDING_PER_USER,
} from './canvas.constants';
import { signExport } from './utils/canvas-export-link.util';

const FEED = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'feed.json'), 'utf8')) as Record<
  string,
  unknown
>;
const TEXT_ONLY = {
  ...FEED,
  layers: (FEED.layers as Array<Record<string, unknown>>).filter(
    (l) => l.type === 'text' || l.type === 'price_badge',
  ),
};
const SECRET = 'segredo-de-teste-com-32-caracteres-no-minimo';
const EXPORT_ID = '00000000-0000-4000-8000-000000000030';
const DESIGN_ID = '00000000-0000-4000-8000-000000000010';
const UPLOAD_ID = (FEED.layers as Array<Record<string, unknown>>).find((l) => l.type === 'image')!
  .uploadId as string;
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

describe('CanvasExportsService', () => {
  let db: {
    canvasDesign: { findFirst: jest.Mock };
    canvasExport: Record<
      'findFirst' | 'findUnique' | 'findMany' | 'create' | 'count' | 'updateMany' | 'deleteMany',
      jest.Mock
    >;
    canvasUpload: { findMany: jest.Mock };
    $transaction: jest.Mock;
    $executeRaw: jest.Mock;
  };
  let queue: { enqueue: jest.Mock };
  let storage: Record<'put' | 'stream' | 'delete', jest.Mock>;
  let renderer: { render: jest.Mock };
  let service: CanvasExportsService;

  beforeEach(() => {
    db = {
      canvasDesign: {
        findFirst: jest.fn().mockResolvedValue({ id: DESIGN_ID, document: TEXT_ONLY }),
      },
      canvasExport: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn().mockResolvedValue({ userId: 'A', designId: DESIGN_ID }),
        create: jest.fn().mockResolvedValue({ id: EXPORT_ID, status: 'QUEUED' }),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn().mockResolvedValue([]),
        deleteMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      canvasUpload: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(),
      $executeRaw: jest.fn().mockResolvedValue(0),
    };
    db.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(db));
    queue = { enqueue: jest.fn().mockResolvedValue(undefined) };
    storage = {
      put: jest.fn().mockResolvedValue(undefined),
      stream: jest.fn().mockResolvedValue(Readable.from([Buffer.from('img')])),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    renderer = { render: jest.fn().mockResolvedValue(PNG) };
    const config = {
      get: (key: string) =>
        ({ CANVAS_UPLOAD_URL_SECRET: SECRET, API_BASE_URL: 'https://api.example.com/' })[key],
    } as unknown as ConfigService;
    service = new CanvasExportsService(
      db as unknown as PrismaService,
      queue as unknown as CanvasExportQueueService,
      storage as unknown as CanvasStorage,
      renderer as unknown as CanvasRenderer,
      config,
    );
  });

  const statuses = () =>
    db.canvasExport.updateMany.mock.calls.map((c) => c[0].data.status ?? c[0].data);
  const failedWith = (code: string) =>
    expect(db.canvasExport.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'FAILED', errorCode: code } }),
    );

  describe('create', () => {
    it('arte de outro usuário, inexistente ou modelo: 404, sem pedido e sem fila', async () => {
      db.canvasDesign.findFirst.mockResolvedValue(null);
      await expect(service.create('B', DESIGN_ID)).rejects.toBeInstanceOf(NotFoundException);
      expect(db.canvasDesign.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: DESIGN_ID, userId: 'B', isTemplate: false } }),
      );
      expect(db.canvasExport.create).not.toHaveBeenCalled();
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('cria o pedido do dono sob a trava do usuário e enfileira depois (202)', async () => {
      const res = await service.create('A', DESIGN_ID);
      expect(res).toEqual({ id: EXPORT_ID, status: 'queued', created: true });
      expect(db.canvasExport.create.mock.calls[0][0].data).toEqual({
        userId: 'A',
        designId: DESIGN_ID,
      });
      expect(db.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
        db.canvasExport.create.mock.invocationCallOrder[0],
      );
      expect(queue.enqueue).toHaveBeenCalledWith(EXPORT_ID);
    });

    it('já há pedido em andamento da mesma arte: devolve o mesmo, sem criar nem enfileirar (200)', async () => {
      db.canvasExport.findFirst.mockResolvedValue({ id: EXPORT_ID, status: 'PROCESSING' });
      const res = await service.create('A', DESIGN_ID);
      expect(res).toEqual({ id: EXPORT_ID, status: 'processing', created: false });
      expect(db.canvasExport.create).not.toHaveBeenCalled();
      expect(queue.enqueue).not.toHaveBeenCalled();
    });

    it('só considera em andamento o que é recente (pedido travado não bloqueia um novo)', async () => {
      await service.create('A', DESIGN_ID);
      const where = db.canvasExport.findFirst.mock.calls[0][0].where;
      expect(where).toMatchObject({
        userId: 'A',
        designId: DESIGN_ID,
        status: { in: ['QUEUED', 'PROCESSING'] },
      });
      expect(where.createdAt.gte).toBeInstanceOf(Date);
    });

    it('teto de pedidos em andamento por usuário: 429 CANVAS_EXPORT_BUSY e nada criado', async () => {
      db.canvasExport.count.mockResolvedValue(CANVAS_EXPORT_MAX_PENDING_PER_USER);
      const err = await service.create('A', DESIGN_ID).catch((e: HttpException) => e);
      expect(err).toBeInstanceOf(HttpException);
      expect((err as HttpException).getStatus()).toBe(429);
      expect((err as HttpException).getResponse()).toMatchObject({ code: 'CANVAS_EXPORT_BUSY' });
      expect(db.canvasExport.create).not.toHaveBeenCalled();
    });

    it('fila fora do ar: o pedido vira FAILED (não fica QUEUED para sempre) e responde 503', async () => {
      queue.enqueue.mockRejectedValue(new Error('redis'));
      await expect(service.create('A', DESIGN_ID)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      failedWith(ERR.enqueueFailed);
    });
  });

  describe('get', () => {
    const row = (over: Record<string, unknown> = {}) => ({
      id: EXPORT_ID,
      status: 'DONE',
      errorCode: null,
      storageKey: `${EXPORT_ID}.png`,
      createdAt: new Date(),
      expiresAt: new Date(Date.now() + 300_000),
      ...over,
    });

    it('pedido de outro usuário ou inexistente: 404 (sempre escopado por userId)', async () => {
      await expect(service.get('B', EXPORT_ID)).rejects.toMatchObject({
        message: 'Exportação não encontrada',
      });
      expect(db.canvasExport.findFirst.mock.calls[0][0].where).toEqual({
        id: EXPORT_ID,
        userId: 'B',
      });
    });

    it.each([
      ['QUEUED', 'queued'],
      ['PROCESSING', 'processing'],
    ])('%s → %s, sem url', async (status, api) => {
      db.canvasExport.findFirst.mockResolvedValue(row({ status }));
      expect(await service.get('A', EXPORT_ID)).toEqual({ id: EXPORT_ID, status: api });
    });

    it('em andamento há mais tempo que o limite: vira FAILED com CANVAS_EXPORT_TIMEOUT', async () => {
      db.canvasExport.findFirst.mockResolvedValue(
        row({ status: 'PROCESSING', createdAt: new Date(Date.now() - 3_600_000) }),
      );
      expect(await service.get('A', EXPORT_ID)).toEqual({
        id: EXPORT_ID,
        status: 'failed',
        errorCode: ERR.timeout,
      });
      failedWith(ERR.timeout);
    });

    it('corrida: o worker grava DONE antes da falha -> não diz failed, relê e devolve o estado real', async () => {
      const old = new Date(Date.now() - 3_600_000);
      db.canvasExport.findFirst
        .mockResolvedValueOnce(row({ status: 'PROCESSING', createdAt: old }))
        .mockResolvedValueOnce(
          row({ status: 'FAILED', errorCode: ERR.renderFailed, createdAt: old }),
        );
      db.canvasExport.updateMany.mockResolvedValueOnce({ count: 0 });
      expect(await service.get('A', EXPORT_ID)).toEqual({
        id: EXPORT_ID,
        status: 'failed',
        errorCode: ERR.renderFailed,
      });
      expect(db.canvasExport.findFirst).toHaveBeenCalledTimes(2);
    });

    it('failed traz só o código fixo', async () => {
      db.canvasExport.findFirst.mockResolvedValue(
        row({ status: 'FAILED', errorCode: ERR.tooLarge }),
      );
      expect(await service.get('A', EXPORT_ID)).toEqual({
        id: EXPORT_ID,
        status: 'failed',
        errorCode: ERR.tooLarge,
      });
    });

    it('done traz url assinada com a validade do próprio pedido', async () => {
      const r = row();
      db.canvasExport.findFirst.mockResolvedValue(r);
      const res = await service.get('A', EXPORT_ID);
      const exp = Math.floor(r.expiresAt.getTime() / 1000);
      expect(res).toEqual({
        id: EXPORT_ID,
        status: 'done',
        url: `https://api.example.com/api/v1/canvas/exports/${EXPORT_ID}/file?expires=${exp}&signature=${signExport(SECRET, EXPORT_ID, exp)}`,
        expiresAt: r.expiresAt.toISOString(),
      });
    });

    it('done vencido: vira EXPIRED, apaga o arquivo e não devolve url', async () => {
      db.canvasExport.findFirst.mockResolvedValue(row({ expiresAt: new Date(Date.now() - 1000) }));
      expect(await service.get('A', EXPORT_ID)).toEqual({ id: EXPORT_ID, status: 'expired' });
      expect(storage.delete).toHaveBeenCalledWith(`${EXPORT_ID}.png`);
    });
  });

  describe('openFile', () => {
    const link = (secret = SECRET, id = EXPORT_ID) => {
      const exp = Math.floor(Date.now() / 1000) + 300;
      return [id, String(exp), signExport(secret, id, exp)] as const;
    };

    it('assinatura inválida: 403 antes de tocar banco ou disco', async () => {
      await expect(
        service.openFile(...link('outro-segredo-com-32-caracteres-no-minimo')),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(db.canvasExport.findFirst).not.toHaveBeenCalled();
      expect(storage.stream).not.toHaveBeenCalled();
    });

    it('pedido que não está DONE e válido: o mesmo 403', async () => {
      db.canvasExport.findFirst.mockResolvedValue(null);
      await expect(service.openFile(...link())).rejects.toBeInstanceOf(ForbiddenException);
      expect(db.canvasExport.findFirst.mock.calls[0][0].where).toMatchObject({
        id: EXPORT_ID,
        status: 'DONE',
      });
    });

    it('link válido: abre o PNG do pedido', async () => {
      db.canvasExport.findFirst.mockResolvedValue({ storageKey: `${EXPORT_ID}.png`, sizeBytes: 7 });
      const f = await service.openFile(...link());
      expect(f.sizeBytes).toBe(7);
      expect(storage.stream).toHaveBeenCalledWith(`${EXPORT_ID}.png`);
    });

    it('arquivo sumiu do armazenamento: o mesmo 403', async () => {
      db.canvasExport.findFirst.mockResolvedValue({ storageKey: `${EXPORT_ID}.png`, sizeBytes: 7 });
      storage.stream.mockRejectedValue(new Error('ENOENT'));
      await expect(service.openFile(...link())).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('process', () => {
    it('pedido que não está mais em andamento é ignorado (idempotente)', async () => {
      db.canvasExport.updateMany.mockResolvedValue({ count: 0 });
      await service.process(EXPORT_ID);
      expect(renderer.render).not.toHaveBeenCalled();
      expect(storage.put).not.toHaveBeenCalled();
    });

    it('desenha só a arte do dono do pedido e grava o PNG com validade', async () => {
      await service.process(EXPORT_ID);
      expect(db.canvasDesign.findFirst.mock.calls[0][0].where).toEqual({
        id: DESIGN_ID,
        userId: 'A',
        isTemplate: false,
      });
      const input = renderer.render.mock.calls[0][0];
      expect(input.document).toMatchObject({ width: 1080, height: 1080 });
      expect(storage.delete).toHaveBeenCalledWith(`${EXPORT_ID}.png`); // antes do put (repetição não colide)
      expect(storage.put).toHaveBeenCalledWith(`${EXPORT_ID}.png`, PNG);
      const done = db.canvasExport.updateMany.mock.calls.find(
        (c) => c[0].data.status === 'DONE',
      )![0];
      expect(done.where).toEqual({ id: EXPORT_ID, status: 'PROCESSING' });
      expect(done.data).toMatchObject({
        storageKey: `${EXPORT_ID}.png`,
        sizeBytes: PNG.length,
        errorCode: null,
      });
      expect(done.data.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });

    it('arte sumiu ou saiu do dono: FAILED CANVAS_EXPORT_DESIGN_GONE, sem desenhar', async () => {
      db.canvasDesign.findFirst.mockResolvedValue(null);
      await service.process(EXPORT_ID);
      failedWith(ERR.designGone);
      expect(renderer.render).not.toHaveBeenCalled();
    });

    it('documento gravado inválido: FAILED CANVAS_EXPORT_DOCUMENT_INVALID', async () => {
      db.canvasDesign.findFirst.mockResolvedValue({ document: { version: 1 } });
      await service.process(EXPORT_ID);
      failedWith(ERR.documentInvalid);
    });

    describe('com imagem', () => {
      beforeEach(() => {
        db.canvasDesign.findFirst.mockResolvedValue({ document: FEED });
      });

      it('só lê uploads do dono; imagem de outro usuário (ou apagada) = FAILED IMAGE_MISSING', async () => {
        db.canvasUpload.findMany.mockResolvedValue([]); // nenhuma é do dono
        await service.process(EXPORT_ID);
        expect(db.canvasUpload.findMany.mock.calls[0][0].where).toMatchObject({ userId: 'A' });
        failedWith(ERR.imageMissing);
        expect(renderer.render).not.toHaveBeenCalled();
      });

      it('arquivo da imagem sumiu do armazenamento: FAILED IMAGE_MISSING', async () => {
        const ids = (FEED.layers as Array<Record<string, unknown>>)
          .filter((l) => l.uploadId)
          .map((l) => l.uploadId as string);
        db.canvasUpload.findMany.mockResolvedValue(
          [...new Set(ids)].map((id) => ({ id, storageKey: `${id}.png` })),
        );
        storage.stream.mockRejectedValue(new Error('ENOENT'));
        await service.process(EXPORT_ID);
        failedWith(ERR.imageMissing);
      });

      it('entrega ao renderizador os bytes das imagens por uploadId (e só eles)', async () => {
        const ids = [
          ...new Set(
            (FEED.layers as Array<Record<string, unknown>>)
              .filter((l) => l.uploadId)
              .map((l) => l.uploadId as string),
          ),
        ];
        db.canvasUpload.findMany.mockResolvedValue(
          ids.map((id) => ({ id, storageKey: `${id}.png` })),
        );
        await service.process(EXPORT_ID);
        const { images } = renderer.render.mock.calls[0][0] as { images: Map<string, Buffer> };
        expect([...images.keys()].sort()).toEqual([...ids].sort());
        expect(images.get(UPLOAD_ID)?.toString()).toBe('img');
      });
    });

    it('renderizador com falha previsível: FAILED com o código dele e SEM lançar (a fila não repete)', async () => {
      renderer.render.mockRejectedValue(new CanvasRenderError(ERR.rendererUnavailable));
      await expect(service.process(EXPORT_ID)).resolves.toBeUndefined();
      failedWith(ERR.rendererUnavailable);
      expect(storage.put).not.toHaveBeenCalled();
    });

    it('erro inesperado do renderizador: LANÇA para a fila repetir e não grava nada', async () => {
      renderer.render.mockRejectedValue(new Error('boom'));
      await expect(service.process(EXPORT_ID)).rejects.toThrow('boom');
      expect(storage.put).not.toHaveBeenCalled();
      expect(statuses()).not.toContain('DONE');
    });

    it.each([
      ['vazio', Buffer.alloc(0)],
      ['acima de 8 MB', Buffer.alloc(CANVAS_EXPORT_MAX_BYTES + 1)],
    ])('PNG %s: FAILED CANVAS_EXPORT_TOO_LARGE e nada é gravado', async (_n, png) => {
      renderer.render.mockResolvedValue(png);
      await service.process(EXPORT_ID);
      failedWith(ERR.tooLarge);
      expect(storage.put).not.toHaveBeenCalled();
    });

    it('exatamente 8 MB passa', async () => {
      renderer.render.mockResolvedValue(Buffer.alloc(CANVAS_EXPORT_MAX_BYTES));
      await service.process(EXPORT_ID);
      expect(storage.put).toHaveBeenCalled();
    });

    it('pedido apagado no meio do desenho (arte excluída): não deixa o PNG órfão', async () => {
      db.canvasExport.updateMany
        .mockResolvedValueOnce({ count: 1 }) // claim
        .mockResolvedValueOnce({ count: 0 }); // DONE não casa mais
      await service.process(EXPORT_ID);
      expect(storage.delete).toHaveBeenLastCalledWith(`${EXPORT_ID}.png`);
    });
  });

  describe('sweep (PNG vencido que ninguém consultou)', () => {
    it('expira os DONE vencidos, apaga o arquivo de cada um e devolve a contagem', async () => {
      db.canvasExport.findMany.mockResolvedValue([
        { id: 'e1', storageKey: 'e1.png' },
        { id: 'e2', storageKey: 'e2.png' },
      ]);
      db.canvasExport.deleteMany.mockResolvedValue({ count: 3 });
      expect(await service.sweep()).toEqual({ expired: 2, removed: 3 });
      const { OR } = db.canvasExport.findMany.mock.calls[0][0].where;
      expect(OR[0]).toMatchObject({ status: 'DONE' });
      expect(OR[0].expiresAt.lt).toBeInstanceOf(Date);
      // EXPIRED que ainda guarda a chave: exclusão que falhou antes (#1054).
      expect(OR[1]).toEqual({ status: 'EXPIRED', storageKey: { not: null } });
      expect(storage.delete).toHaveBeenCalledWith('e1.png');
      expect(storage.delete).toHaveBeenCalledWith('e2.png');
    });

    it('só apaga do banco pedido terminado (EXPIRED/FAILED) com mais de 24 h; nunca em andamento ou pronto', async () => {
      await service.sweep();
      const where = db.canvasExport.deleteMany.mock.calls[0][0].where;
      // EXPIRED só sai do banco sem chave: com chave, o arquivo ainda não foi apagado.
      expect(where.OR).toEqual([{ status: 'FAILED' }, { status: 'EXPIRED', storageKey: null }]);
      expect(where.updatedAt.lt.getTime()).toBeLessThan(Date.now() - 23 * 3_600_000);
    });

    it('falha ao apagar um arquivo não derruba a varredura', async () => {
      db.canvasExport.findMany.mockResolvedValue([{ id: 'e1', storageKey: 'e1.png' }]);
      storage.delete.mockRejectedValue(new Error('EBUSY'));
      await expect(service.sweep()).resolves.toMatchObject({ expired: 1 });
    });
  });

  describe('#1054: PNG órfão e exclusão que falhou', () => {
    const KEY = `${EXPORT_ID}.png`;

    it('put concluiu e o UPDATE para DONE falhou: a falha final apaga o PNG do pedido', async () => {
      db.canvasExport.updateMany
        .mockResolvedValueOnce({ count: 1 }) // claim
        .mockRejectedValueOnce(new Error('conexão caiu')); // DONE
      await expect(service.process(EXPORT_ID)).rejects.toThrow('conexão caiu');
      expect(storage.put).toHaveBeenCalledWith(KEY, PNG);
      storage.delete.mockClear();

      // Última tentativa da fila: o processador marca FAILED.
      db.canvasExport.updateMany.mockResolvedValueOnce({ count: 1 });
      await service.fail(EXPORT_ID, ERR.renderFailed);

      failedWith(ERR.renderFailed);
      expect(storage.delete).toHaveBeenCalledWith(KEY);
    });

    it('pedido que já não estava pendente: marcar falha não apaga nada', async () => {
      db.canvasExport.updateMany.mockResolvedValueOnce({ count: 0 });
      await service.fail(EXPORT_ID, ERR.renderFailed);
      expect(storage.delete).not.toHaveBeenCalled();
    });

    it('erro ao apagar o PNG de um pedido que falhou não muda o resultado', async () => {
      storage.delete.mockRejectedValueOnce(new Error('EBUSY'));
      await expect(service.fail(EXPORT_ID, ERR.renderFailed)).resolves.toBeUndefined();
      failedWith(ERR.renderFailed);
    });

    it('exclusão falhou: a chave fica na linha; a próxima varredura apaga e só então limpa a chave', async () => {
      db.canvasExport.findMany.mockResolvedValue([{ id: 'e1', storageKey: 'e1.png' }]);
      storage.delete.mockRejectedValueOnce(new Error('S3 503'));

      await service.sweep();

      const clearKey = (c: { data: Record<string, unknown> }[]) => 'storageKey' in c[0].data;
      expect(db.canvasExport.updateMany.mock.calls.filter(clearKey)).toHaveLength(0);

      // Próxima rodada: a linha veio pelo ramo EXPIRED com chave e o arquivo sai.
      await service.sweep();

      expect(storage.delete).toHaveBeenCalledTimes(2);
      expect(db.canvasExport.updateMany).toHaveBeenCalledWith({
        where: { id: 'e1', status: 'EXPIRED', storageKey: 'e1.png' },
        data: { storageKey: null, sizeBytes: null },
      });
    });
  });

  describe('arquivos de uma arte apagada', () => {
    it('deleteForDesign apaga só os pedidos do dono daquela arte e devolve as chaves dos PNG gravados', async () => {
      const tx = {
        $queryRaw: jest.fn().mockResolvedValue([{ storageKey: 'a.png' }, { storageKey: null }]),
      };
      expect(await service.deleteForDesign(tx as never, 'A', DESIGN_ID)).toEqual(['a.png']);
      const [strings, ...values] = tx.$queryRaw.mock.calls[0] as [
        TemplateStringsArray,
        ...string[],
      ];
      expect(strings.join('?')).toMatch(/DELETE FROM "CanvasExport"[\s\S]*RETURNING "storageKey"/);
      expect(values).toEqual([DESIGN_ID, 'A']);
    });

    it('arte apagada entre a checagem e o pedido: FK quebrada vira 404, não 500', async () => {
      db.canvasExport.create.mockRejectedValue(Object.assign(new Error('fk'), { code: 'P2003' }));
      await expect(service.create('A', DESIGN_ID)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('deleteFiles tenta todos mesmo se um falhar', async () => {
      storage.delete.mockRejectedValueOnce(new Error('EBUSY')).mockResolvedValue(undefined);
      await service.deleteFiles(['a.png', 'b.png']);
      expect(storage.delete).toHaveBeenCalledTimes(2);
    });
  });
});
