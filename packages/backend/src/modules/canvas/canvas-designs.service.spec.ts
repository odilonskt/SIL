import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { CANVAS_DESIGN_NAME_MAX_LENGTH, CANVAS_INVALID_CODE } from './canvas.constants';
import { CanvasDesignsService } from './canvas-designs.service';
import { CanvasExportsService } from './canvas-exports.service';
import { CanvasUploadsService } from './canvas-uploads.service';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';

const VALID_DOC = JSON.parse(
  readFileSync(join(__dirname, 'fixtures', 'feed.json'), 'utf8'),
) as Record<string, unknown>;
const UPLOAD_ID = '00000000-0000-4000-8000-000000000077';
const ID = '00000000-0000-4000-8000-000000000010';

describe('CanvasDesignsService', () => {
  let db: {
    canvasDesign: Record<
      'create' | 'findMany' | 'findFirst' | 'count' | 'updateMany' | 'deleteMany',
      jest.Mock
    >;
    $transaction: jest.Mock;
    $executeRaw: jest.Mock;
  };
  let uploads: { assertOwnedUploadIds: jest.Mock };
  let exportsSvc: { fileKeysOfDesign: jest.Mock; deleteFiles: jest.Mock };
  let planAccess: { assertCanCreateCanvasDesign: jest.Mock };
  let service: CanvasDesignsService;

  beforeEach(() => {
    db = {
      canvasDesign: {
        create: jest.fn().mockResolvedValue({ id: ID }),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue({ id: ID }),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      $transaction: jest.fn(),
      $executeRaw: jest.fn().mockResolvedValue(0),
    };
    db.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(db));
    uploads = { assertOwnedUploadIds: jest.fn().mockResolvedValue(undefined) };
    planAccess = { assertCanCreateCanvasDesign: jest.fn().mockResolvedValue(undefined) };
    exportsSvc = {
      fileKeysOfDesign: jest.fn().mockResolvedValue([]),
      deleteFiles: jest.fn().mockResolvedValue(undefined),
    };
    service = new CanvasDesignsService(
      db as unknown as PrismaService,
      planAccess as unknown as PlanAccessService,
      uploads as unknown as CanvasUploadsService,
      exportsSvc as unknown as CanvasExportsService,
    );
  });

  describe('posse de uploadId (BR-CANV-004)', () => {
    const layers = VALID_DOC.layers as Array<Record<string, unknown>>;
    const image = layers.find((l) => l.type === 'image') as Record<string, unknown>;
    const withImage = {
      ...VALID_DOC,
      layers: [{ ...image, id: 'img-other', uploadId: UPLOAD_ID }],
    };

    beforeEach(() => {
      uploads.assertOwnedUploadIds.mockRejectedValue(
        new NotFoundException('Imagem não encontrada'),
      );
    });

    it('create com upload de outro usuário: 404 e nada gravado', async () => {
      await expect(service.create('B', { name: 'x', document: withImage })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(uploads.assertOwnedUploadIds).toHaveBeenCalledWith('B', [UPLOAD_ID], db);
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });

    it('update com upload de outro usuário: 404 e nada atualizado', async () => {
      await expect(service.update('B', ID, { document: withImage })).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(db.canvasDesign.updateMany).not.toHaveBeenCalled();
    });

    it('duplicate com upload de outro usuário: 404 e nada criado', async () => {
      db.canvasDesign.findFirst.mockResolvedValue({
        name: 'a',
        format: 'feed',
        document: withImage,
      });
      await expect(service.duplicate('B', ID)).rejects.toBeInstanceOf(NotFoundException);
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });
  });

  describe('create', () => {
    it('confere o limite na transação e grava com userId do autenticado e format do parse', async () => {
      await service.create('A', { name: 'Minha', document: VALID_DOC });
      expect(planAccess.assertCanCreateCanvasDesign).toHaveBeenCalledWith('A', db);
      const { data } = db.canvasDesign.create.mock.calls[0][0] as { data: Record<string, unknown> };
      expect(data).toMatchObject({ userId: 'A', name: 'Minha', format: VALID_DOC.format });
      expect(data).not.toHaveProperty('isTemplate');
    });

    it('limite atingido: 403 com code e nada é gravado', async () => {
      planAccess.assertCanCreateCanvasDesign.mockRejectedValue(
        new ForbiddenException({ code: 'CANVAS_PLAN_LIMIT', message: 'x' }),
      );
      await expect(service.create('A', { name: 'a', document: VALID_DOC })).rejects.toMatchObject({
        response: { code: 'CANVAS_PLAN_LIMIT' },
      });
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });

    it('documento inválido: 400 com code, sem abrir transação', async () => {
      const err = await service.create('A', { name: 'a', document: { nope: 1 } }).catch((e) => e);
      expect(err).toBeInstanceOf(BadRequestException);
      expect((err as BadRequestException).getResponse()).toMatchObject({
        code: CANVAS_INVALID_CODE,
      });
      expect(db.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('ownership: arte de outro usuário (B) é 404 com a mesma mensagem', () => {
    beforeEach(() => {
      db.canvasDesign.findFirst.mockResolvedValue(null);
      db.canvasDesign.updateMany.mockResolvedValue({ count: 0 });
      db.canvasDesign.deleteMany.mockResolvedValue({ count: 0 });
    });
    const expectNotFound = async (p: Promise<unknown>) => {
      await expect(p).rejects.toBeInstanceOf(NotFoundException);
      await expect(p).rejects.toMatchObject({ message: 'Arte não encontrada' });
    };

    it('ler', async () => {
      await expectNotFound(service.findOne('B', ID));
      expect(db.canvasDesign.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: ID, userId: 'B', isTemplate: false } }),
      );
    });
    it('atualizar', async () => {
      await expectNotFound(service.update('B', ID, { name: 'x' }));
      expect(db.canvasDesign.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: ID, userId: 'B', isTemplate: false } }),
      );
    });
    it('duplicar', async () => {
      await expectNotFound(service.duplicate('B', ID));
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });
    it('apagar', async () => {
      await expectNotFound(service.remove('B', ID));
      expect(db.canvasDesign.deleteMany).toHaveBeenCalledWith({
        where: { id: ID, userId: 'B', isTemplate: false },
      });
    });
  });

  describe('update', () => {
    it('sem name nem document: 400', async () => {
      await expect(service.update('A', ID, {})).rejects.toBeInstanceOf(BadRequestException);
    });
    it('document inválido: 400 e nada é gravado', async () => {
      await expect(service.update('A', ID, { document: null })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(db.canvasDesign.updateMany).not.toHaveBeenCalled();
    });
    it('document válido grava o format do parse', async () => {
      await service.update('A', ID, { document: VALID_DOC });
      const { data } = db.canvasDesign.updateMany.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(data.format).toBe(VALID_DOC.format);
    });
    it('com document: toma a trava do usuário e confere a posse dos uploads na mesma transação', async () => {
      await service.update('A', ID, { document: VALID_DOC });
      expect(db.$transaction).toHaveBeenCalledTimes(1);
      expect(db.$executeRaw).toHaveBeenCalledTimes(1);
      expect(uploads.assertOwnedUploadIds).toHaveBeenCalledWith('A', expect.any(Array), db);
      // A trava vem antes da conferência e da gravação (senão o DELETE de upload se intercala).
      const lock = db.$executeRaw.mock.invocationCallOrder[0];
      expect(lock).toBeLessThan(uploads.assertOwnedUploadIds.mock.invocationCallOrder[0]);
      expect(lock).toBeLessThan(db.canvasDesign.updateMany.mock.invocationCallOrder[0]);
    });
    it('só com name: não precisa da trava nem da conferência de uploads', async () => {
      await service.update('A', ID, { name: 'novo' });
      expect(db.$executeRaw).not.toHaveBeenCalled();
      expect(uploads.assertOwnedUploadIds).not.toHaveBeenCalled();
    });
  });

  describe('duplicate', () => {
    it('cria cópia no limite do nome, confere o limite e não altera a original', async () => {
      db.canvasDesign.findFirst.mockResolvedValue({
        name: 'x'.repeat(CANVAS_DESIGN_NAME_MAX_LENGTH),
        format: 'feed',
        document: VALID_DOC,
      });
      await service.duplicate('A', ID);
      expect(planAccess.assertCanCreateCanvasDesign).toHaveBeenCalledWith('A', db);
      const { data } = db.canvasDesign.create.mock.calls[0][0] as {
        data: { name: string; userId: string };
      };
      expect(data.name).toHaveLength(CANVAS_DESIGN_NAME_MAX_LENGTH);
      expect(data.name.startsWith('Cópia de ')).toBe(true);
      expect(data.userId).toBe('A');
      expect(db.canvasDesign.updateMany).not.toHaveBeenCalled();
      expect(db.canvasDesign.deleteMany).not.toHaveBeenCalled();
    });
    it('limite atingido: 403 e nada criado', async () => {
      planAccess.assertCanCreateCanvasDesign.mockRejectedValue(
        new ForbiddenException({ code: 'CANVAS_PLAN_LIMIT' }),
      );
      await expect(service.duplicate('A', ID)).rejects.toBeInstanceOf(ForbiddenException);
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('filtra por usuário, formato e exclui modelos; devolve a página', async () => {
      db.canvasDesign.count.mockResolvedValue(7);
      const out = await service.list('A', { format: 'stories', page: 2, pageSize: 5 });
      expect(db.canvasDesign.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'A', isTemplate: false, format: 'stories' },
          skip: 5,
          take: 5,
        }),
      );
      expect(out).toEqual({ items: [], total: 7, page: 2, pageSize: 5 });
    });
    it('a lista devolve resumo: select sem document', async () => {
      await service.list('A', { page: 1, pageSize: 20 });
      const { select } = db.canvasDesign.findMany.mock.calls[0][0] as {
        select: Record<string, boolean>;
      };
      expect(select).not.toHaveProperty('document');
      expect(Object.keys(select).sort()).toEqual([
        'createdAt',
        'format',
        'id',
        'name',
        'updatedAt',
      ]);
    });
    it('sem formato não filtra por formato', async () => {
      await service.list('A', { page: 1, pageSize: 20 });
      expect(db.canvasDesign.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'A', isTemplate: false } }),
      );
    });
  });

  describe('remove e os PNG de exportação (BR-CANV-013)', () => {
    it('lê as chaves dos PNG do dono antes de apagar a arte e apaga os arquivos depois', async () => {
      exportsSvc.fileKeysOfDesign.mockResolvedValue(['a.png', 'b.png']);
      await service.remove('A', ID);
      expect(exportsSvc.fileKeysOfDesign).toHaveBeenCalledWith('A', ID);
      expect(exportsSvc.fileKeysOfDesign.mock.invocationCallOrder[0]).toBeLessThan(
        db.canvasDesign.deleteMany.mock.invocationCallOrder[0],
      );
      expect(exportsSvc.deleteFiles).toHaveBeenCalledWith(['a.png', 'b.png']);
    });

    it('arte que não existe ou é de outro usuário: 404 e nenhum arquivo é apagado', async () => {
      exportsSvc.fileKeysOfDesign.mockResolvedValue([]);
      db.canvasDesign.deleteMany.mockResolvedValue({ count: 0 });
      await expect(service.remove('B', ID)).rejects.toBeInstanceOf(NotFoundException);
      expect(exportsSvc.deleteFiles).not.toHaveBeenCalled();
    });
  });
});
