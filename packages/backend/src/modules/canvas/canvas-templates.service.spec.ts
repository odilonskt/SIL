import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { readFileSync } from 'fs';
import { join } from 'path';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { PrismaService } from '../shared/prisma/prisma.service';
import { CanvasTemplatesService } from './canvas-templates.service';
import { CanvasUploadsService } from './canvas-uploads.service';
import {
  CANVAS_MAX_TEMPLATES_PER_USER,
  CANVAS_TEMPLATE_LIMIT_CODE,
  CANVAS_TEMPLATE_TEXT_TOO_LONG_CODE,
  CANVAS_TEMPLATE_VARIABLE_MISSING_CODE,
} from './canvas.constants';

type Layer = Record<string, unknown>;
const FEED = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'feed.json'), 'utf8')) as {
  layers: Layer[];
} & Record<string, unknown>;

const TEMPLATE_ID = '00000000-0000-4000-8000-000000000040';
const DESIGN_ID = '00000000-0000-4000-8000-000000000010';
const PRODUCT_ID = '00000000-0000-4000-8000-000000000020';

/** Documento do fixture com as variáveis nos textos: título no texto, preço no selo e (opcional) a loja. */
function templateDoc(opts: { loja?: boolean } = {}) {
  const layers = FEED.layers.map((layer) => {
    if (layer.type === 'text') return { ...layer, text: '{{titulo}}' };
    if (layer.type === 'price_badge') return { ...layer, text: '{{preco}}' };
    return layer;
  });
  if (opts.loja) {
    const text = layers.find((l) => l.type === 'text') as Layer;
    layers.push({ ...text, id: 'loja', text: 'na {{loja}}', zIndex: layers.length });
  }
  return { ...FEED, layers };
}

const textsOf = (doc: unknown) =>
  ((doc as { layers: Layer[] }).layers as Layer[])
    .filter((l) => l.type === 'text' || l.type === 'price_badge')
    .map((l) => l.text);

describe('CanvasTemplatesService', () => {
  let db: {
    canvasDesign: Record<'create' | 'findMany' | 'findFirst' | 'count' | 'deleteMany', jest.Mock>;
    product: { findFirst: jest.Mock };
    $transaction: jest.Mock;
    $executeRaw: jest.Mock;
  };
  let uploads: { assertOwnedUploadIds: jest.Mock };
  let planAccess: { assertCanCreateCanvasDesign: jest.Mock };
  let service: CanvasTemplatesService;

  beforeEach(() => {
    db = {
      canvasDesign: {
        create: jest
          .fn()
          .mockImplementation(({ data }: { data: Record<string, unknown> }) =>
            Promise.resolve({ id: 'novo', ...data }),
          ),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        count: jest.fn().mockResolvedValue(0),
        deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      product: { findFirst: jest.fn() },
      $transaction: jest.fn(),
      $executeRaw: jest.fn().mockResolvedValue(0),
    };
    db.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => fn(db));
    uploads = { assertOwnedUploadIds: jest.fn().mockResolvedValue(undefined) };
    planAccess = { assertCanCreateCanvasDesign: jest.fn().mockResolvedValue(undefined) };
    service = new CanvasTemplatesService(
      db as unknown as PrismaService,
      planAccess as unknown as PlanAccessService,
      uploads as unknown as CanvasUploadsService,
    );
  });

  describe('saveAsTemplate', () => {
    beforeEach(() => {
      db.canvasDesign.findFirst.mockResolvedValue({
        name: 'Black Friday',
        format: 'feed',
        document: FEED,
      });
    });

    it('arte de outro usuário ou inexistente: 404 e nada gravado', async () => {
      db.canvasDesign.findFirst.mockResolvedValue(null);
      await expect(service.saveAsTemplate('B', DESIGN_ID, {})).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(db.canvasDesign.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: DESIGN_ID, userId: 'B', isTemplate: false } }),
      );
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });

    it('copia a arte para um modelo novo do mesmo usuário, com o nome pedido', async () => {
      const res = await service.saveAsTemplate('A', DESIGN_ID, { name: 'Modelo de oferta' });
      expect(db.canvasDesign.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            userId: 'A',
            name: 'Modelo de oferta',
            format: 'feed',
            document: FEED,
            isTemplate: true,
          },
        }),
      );
      expect(res.isTemplate).toBe(true);
      expect(db.canvasDesign.create.mock.calls[0][0].select).not.toHaveProperty('userId');
    });

    it('sem nome, o modelo leva o nome da arte (também com o corpo ausente)', async () => {
      await service.saveAsTemplate('A', DESIGN_ID, undefined);
      expect(db.canvasDesign.create.mock.calls[0][0].data.name).toBe('Black Friday');
    });

    it('não grava sobre a arte: só cria (a arte original não é atualizada)', async () => {
      await service.saveAsTemplate('A', DESIGN_ID, {});
      expect(db.canvasDesign.create).toHaveBeenCalledTimes(1);
      expect(Object.keys(db.canvasDesign)).not.toContain('update');
    });

    it('no teto de modelos: 409 CANVAS_TEMPLATE_LIMIT e nada gravado', async () => {
      db.canvasDesign.count.mockResolvedValue(CANVAS_MAX_TEMPLATES_PER_USER);
      await expect(service.saveAsTemplate('A', DESIGN_ID, {})).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(service.saveAsTemplate('A', DESIGN_ID, {})).rejects.toMatchObject({
        response: { code: CANVAS_TEMPLATE_LIMIT_CODE },
      });
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });

    it('o teto conta só os modelos do próprio usuário', async () => {
      await service.saveAsTemplate('A', DESIGN_ID, {});
      expect(db.canvasDesign.count).toHaveBeenCalledWith({
        where: { userId: 'A', isTemplate: true },
      });
    });

    it('toma a trava do usuário antes de contar e de gravar, e confere a posse dos uploads', async () => {
      await service.saveAsTemplate('A', DESIGN_ID, {});
      const lock = db.$executeRaw.mock.invocationCallOrder[0];
      expect(lock).toBeLessThan(db.canvasDesign.count.mock.invocationCallOrder[0]);
      expect(lock).toBeLessThan(db.canvasDesign.create.mock.invocationCallOrder[0]);
      expect(uploads.assertOwnedUploadIds).toHaveBeenCalledWith('A', expect.any(Array), db);
    });

    it('lê a arte DEPOIS da trava e dentro da transação (cópia do que está gravado agora)', async () => {
      await service.saveAsTemplate('A', DESIGN_ID, {});
      expect(db.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
        db.canvasDesign.findFirst.mock.invocationCallOrder[0],
      );
      expect(db.$transaction).toHaveBeenCalledTimes(1);
    });

    it('modelo não gasta vaga de arte do plano', async () => {
      await service.saveAsTemplate('A', DESIGN_ID, {});
      expect(planAccess.assertCanCreateCanvasDesign).not.toHaveBeenCalled();
    });
  });

  describe('list', () => {
    it('só os modelos do usuário, por formato, paginados e sem userId', async () => {
      db.canvasDesign.findMany.mockResolvedValue([{ id: TEMPLATE_ID }]);
      db.canvasDesign.count.mockResolvedValue(30);
      const res = await service.list('A', { format: 'stories', page: 2, pageSize: 12 });
      expect(db.canvasDesign.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'A', isTemplate: true, format: 'stories' },
          skip: 12,
          take: 12,
        }),
      );
      expect(db.canvasDesign.findMany.mock.calls[0][0].select).not.toHaveProperty('userId');
      expect(res).toEqual({ items: [{ id: TEMPLATE_ID }], total: 30, page: 2, pageSize: 12 });
    });

    it('sem formato, lista todos os formatos', async () => {
      await service.list('A', { page: 1, pageSize: 12 });
      expect(db.canvasDesign.findMany.mock.calls[0][0].where).toEqual({
        userId: 'A',
        isTemplate: true,
      });
    });
  });

  describe('use', () => {
    const product = (over: Record<string, unknown> = {}) => ({
      name: 'Fone Bluetooth',
      price: 99.9,
      affiliateLinks: [{ marketplace: 'AMAZON' }],
      ...over,
    });
    const created = () => db.canvasDesign.create.mock.calls[0][0].data as Record<string, unknown>;

    beforeEach(() => {
      db.canvasDesign.findFirst.mockResolvedValue({
        name: 'Modelo de oferta',
        document: templateDoc({ loja: true }),
      });
      db.product.findFirst.mockResolvedValue(product());
    });

    it('modelo de outro usuário ou inexistente: 404 e o produto nem é consultado', async () => {
      db.canvasDesign.findFirst.mockResolvedValue(null);
      await expect(service.use('B', TEMPLATE_ID, { productId: PRODUCT_ID })).rejects.toMatchObject({
        message: 'Modelo não encontrado',
      });
      expect(db.canvasDesign.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: TEMPLATE_ID, userId: 'B', isTemplate: true } }),
      );
      expect(db.product.findFirst).not.toHaveBeenCalled();
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });

    it('produto inexistente ou não aprovado: 404', async () => {
      db.product.findFirst.mockResolvedValue(null);
      await expect(service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID })).rejects.toMatchObject({
        message: 'Produto não encontrado',
      });
      expect(db.product.findFirst.mock.calls[0][0].where).toEqual({
        id: PRODUCT_ID,
        status: 'APPROVED',
      });
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });

    it('lê só o link de afiliado do próprio usuário (nunca o de outro)', async () => {
      await service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID });
      expect(db.product.findFirst.mock.calls[0][0].select.affiliateLinks.where).toEqual({
        userId: 'A',
      });
    });

    it('troca titulo, preco e loja pelos dados reais e grava uma arte NOVA', async () => {
      const res = await service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID });
      expect(textsOf(created().document)).toEqual(['Fone Bluetooth', 'R$ 99,90', 'na Amazon']);
      expect(created()).toMatchObject({ userId: 'A', name: 'Modelo de oferta', format: 'feed' });
      expect(created()).not.toHaveProperty('isTemplate');
      expect(res.id).toBe('novo');
    });

    it('o modelo não é alterado: só leitura, nenhum update, documento de origem intacto', async () => {
      const original = templateDoc({ loja: true });
      const snapshot = JSON.stringify(original);
      db.canvasDesign.findFirst.mockResolvedValue({ name: 'M', document: original });
      await service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID });
      expect(JSON.stringify(original)).toBe(snapshot);
      expect(Object.keys(db.canvasDesign)).not.toContain('update');
      expect(db.canvasDesign.create).toHaveBeenCalledTimes(1);
    });

    it('preço ausente: 400 CANVAS_TEMPLATE_VARIABLE_MISSING e nada gravado (nunca "{{preco}}" numa arte)', async () => {
      db.product.findFirst.mockResolvedValue(product({ price: null }));
      const call = service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID });
      await expect(call).rejects.toBeInstanceOf(BadRequestException);
      await expect(service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID })).rejects.toMatchObject({
        response: { code: CANVAS_TEMPLATE_VARIABLE_MISSING_CODE, variables: ['preco'] },
      });
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });

    it('preço zero também conta como sem dado', async () => {
      db.product.findFirst.mockResolvedValue(product({ price: 0 }));
      await expect(service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID })).rejects.toMatchObject({
        response: { variables: ['preco'] },
      });
    });

    it('sem link de afiliado e com {{loja}} no modelo: 400; sem {{loja}}, segue normalmente', async () => {
      db.product.findFirst.mockResolvedValue(product({ affiliateLinks: [] }));
      await expect(service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID })).rejects.toMatchObject({
        response: { variables: ['loja'] },
      });

      db.canvasDesign.findFirst.mockResolvedValue({ name: 'M', document: templateDoc() });
      await expect(service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID })).resolves.toBeDefined();
    });

    it('título com quebra de linha e caractere de controle vira uma linha de texto puro', async () => {
      db.product.findFirst.mockResolvedValue(product({ name: 'Fone\n\tBluetooth   Pro' }));
      await service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID });
      expect(textsOf(created().document)[0]).toBe('Fone Bluetooth Pro');
    });

    it('título longo é cortado no limite do texto e o documento continua válido', async () => {
      db.product.findFirst.mockResolvedValue(product({ name: 'x'.repeat(1000) }));
      await expect(service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID })).resolves.toBeDefined();
      expect(Array.from(textsOf(created().document)[0] as string)).toHaveLength(280);
    });

    it('título que não cabe no selo: 400 CANVAS_TEMPLATE_TEXT_TOO_LONG e nada gravado', async () => {
      const doc = templateDoc();
      const badge = doc.layers.find((l) => l.type === 'price_badge') as Layer;
      badge.text = `${'x'.repeat(40)} {{titulo}}`;
      db.canvasDesign.findFirst.mockResolvedValue({ name: 'M', document: doc });
      await expect(service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID })).rejects.toMatchObject({
        response: { code: CANVAS_TEMPLATE_TEXT_TOO_LONG_CODE, layers: [badge.id] },
      });
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });

    it('limite do plano: 403 propagado e nada gravado', async () => {
      planAccess.assertCanCreateCanvasDesign.mockRejectedValue(new ForbiddenException('limite'));
      await expect(service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID })).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      expect(db.canvasDesign.create).not.toHaveBeenCalled();
    });

    it('vaga do plano e posse dos uploads são conferidas na mesma transação da gravação', async () => {
      await service.use('A', TEMPLATE_ID, { productId: PRODUCT_ID });
      expect(planAccess.assertCanCreateCanvasDesign).toHaveBeenCalledWith('A', db);
      expect(uploads.assertOwnedUploadIds).toHaveBeenCalledWith('A', expect.any(Array), db);
      expect(db.$transaction).toHaveBeenCalledTimes(1);
    });
  });

  describe('remove', () => {
    it('apaga só modelo do próprio usuário (arte comum e de outro usuário não casam)', async () => {
      await expect(service.remove('A', TEMPLATE_ID)).resolves.toBeUndefined();
      expect(db.canvasDesign.deleteMany).toHaveBeenCalledWith({
        where: { id: TEMPLATE_ID, userId: 'A', isTemplate: true },
      });
    });

    it('nada apagado: 404 "Modelo não encontrado"', async () => {
      db.canvasDesign.deleteMany.mockResolvedValue({ count: 0 });
      await expect(service.remove('B', TEMPLATE_ID)).rejects.toMatchObject({
        message: 'Modelo não encontrado',
      });
    });
  });
});
