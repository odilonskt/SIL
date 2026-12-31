import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { readFileSync } from 'fs';
import { join } from 'path';
import { SocialPlatform } from '../../../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PLATFORMS_THAT_FOLLOW, PlanAccessService } from './plan-access.service';

describe('PlanAccessService', () => {
  let service: PlanAccessService;
  let prisma: {
    subscription: {
      findUnique: jest.Mock;
      update: jest.Mock;
      updateMany: jest.Mock;
      findMany: jest.Mock;
      upsert: jest.Mock;
    };
    plan: { findFirst: jest.Mock };
    salesPost: { count: jest.Mock };
    socialConnection: { count: jest.Mock };
    publicationPackCredit: { findFirst: jest.Mock; updateMany: jest.Mock; aggregate: jest.Mock };
    user: { findUnique: jest.Mock };
    aiGeneration: { count: jest.Mock; create: jest.Mock };
    channelList: { count: jest.Mock };
    channelListItem: { count: jest.Mock };
    marketplacePreviewUsage: { count: jest.Mock; create: jest.Mock };
  };
  let config: { get: jest.Mock };

  beforeEach(async () => {
    prisma = {
      subscription: {
        findUnique: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findMany: jest.fn(),
        upsert: jest.fn(),
      },
      plan: { findFirst: jest.fn() },
      salesPost: { count: jest.fn() },
      socialConnection: { count: jest.fn() },
      publicationPackCredit: {
        findFirst: jest.fn().mockResolvedValue(null),
        updateMany: jest.fn(),
        aggregate: jest.fn().mockResolvedValue({ _sum: { remaining: null } }),
      },
      user: { findUnique: jest.fn() },
      aiGeneration: { count: jest.fn(), create: jest.fn() },
      channelList: { count: jest.fn() },
      channelListItem: { count: jest.fn() },
      marketplacePreviewUsage: { count: jest.fn(), create: jest.fn() },
    };
    config = { get: jest.fn((_key: string, def?: number) => def) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PlanAccessService,
        { provide: PrismaService, useValue: prisma },
        { provide: ConfigService, useValue: config },
      ],
    }).compile();

    service = module.get<PlanAccessService>(PlanAccessService);
  });

  describe('assertCanGenerateAi', () => {
    const sub = (max: number) => ({
      status: 'ACTIVE',
      expiresAt: null,
      plan: { maxAiGenerationsPerMonth: max },
    });
    // count é chamado primeiro para o minuto (sem filtro cached), depois para o mês (cached=false)
    const counts = (minute: number, month: number) =>
      prisma.aiGeneration.count.mockImplementation(({ where }) =>
        Promise.resolve('cached' in where ? month : minute),
      );

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue({ isActive: true });
      prisma.subscription.findUnique.mockResolvedValue(sub(10));
      counts(0, 0);
    });

    it('FREE: 9 no mês passa, 10 bloqueia (11ª) com 403, contando só cached=false do usuário', async () => {
      counts(0, 9);
      await expect(service.assertCanGenerateAi('u1')).resolves.toBeUndefined();
      counts(0, 10);
      await expect(service.assertCanGenerateAi('u1')).rejects.toThrow(ForbiddenException);
      const monthCall = prisma.aiGeneration.count.mock.calls.find(([a]) => 'cached' in a.where);
      expect(monthCall?.[0].where).toMatchObject({ userId: 'u1', cached: false });
      expect(monthCall?.[0].where.createdAt.gte).toBeInstanceOf(Date);
    });

    it('início do mês é UTC, mesmo na virada do mês', async () => {
      jest.useFakeTimers({ now: new Date('2026-03-31T23:30:00Z') });
      try {
        await service.assertCanGenerateAi('u1');
        const monthCall = prisma.aiGeneration.count.mock.calls.find(([a]) => 'cached' in a.where);
        expect(monthCall?.[0].where.createdAt.gte).toEqual(new Date('2026-03-01T00:00:00Z'));
      } finally {
        jest.useRealTimers();
      }
    });

    it('plano pago: 99 passa, 100 bloqueia', async () => {
      prisma.subscription.findUnique.mockResolvedValue(sub(100));
      counts(0, 99);
      await expect(service.assertCanGenerateAi('u1')).resolves.toBeUndefined();
      counts(0, 100);
      await expect(service.assertCanGenerateAi('u1')).rejects.toThrow(ForbiddenException);
    });

    it('6ª no minuto (5 linhas, inclusive cached) responde 429 mesmo com cota livre', async () => {
      counts(5, 0);
      await expect(service.assertCanGenerateAi('u1')).rejects.toMatchObject({ status: 429 });
      const minuteCall = prisma.aiGeneration.count.mock.calls.find(([a]) => !('cached' in a.where));
      expect(minuteCall?.[0].where.userId).toBe('u1');
    });

    it('limite do minuto vem de AI_MAX_GENERATIONS_PER_MINUTE', async () => {
      config.get.mockReturnValue(2);
      counts(2, 0);
      await expect(service.assertCanGenerateAi('u1')).rejects.toMatchObject({ status: 429 });
    });

    it('cache hit no minuto conta, mas não entra na cota mensal', async () => {
      counts(5, 0);
      await expect(service.assertCanGenerateAi('u1')).rejects.toMatchObject({ status: 429 });
      counts(4, 0);
      await expect(service.assertCanGenerateAi('u1')).resolves.toBeUndefined();
    });

    it('conta inativa é recusada sem contar nada', async () => {
      prisma.user.findUnique.mockResolvedValue({ isActive: false });
      await expect(service.assertCanGenerateAi('u1')).rejects.toThrow(ForbiddenException);
      expect(prisma.aiGeneration.count).not.toHaveBeenCalled();
    });

    it('sem assinatura válida recusa com 403', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      await expect(service.assertCanGenerateAi('u1')).rejects.toThrow(ForbiddenException);
    });

    it('não exige apiEnabled (plano sem apiEnabled passa)', async () => {
      await expect(service.assertCanGenerateAi('u1')).resolves.toBeUndefined();
      expect(prisma.subscription.findUnique.mock.calls[0][0].select.plan.select).toEqual({
        maxAiGenerationsPerMonth: true,
      });
    });

    it('usuário A não consome a cota de B (contagens sempre por userId)', async () => {
      await service.assertCanGenerateAi('B');
      for (const [a] of prisma.aiGeneration.count.mock.calls) expect(a.where.userId).toBe('B');
    });

    it('recordAiGeneration grava só userId, productId e cached', async () => {
      await service.recordAiGeneration('u1', 'p1', true);
      expect(prisma.aiGeneration.create).toHaveBeenCalledWith({
        data: { userId: 'u1', productId: 'p1', cached: true },
      });
    });
  });

  describe('quem pode comprar pacote de posts extras (#557)', () => {
    const plan = (automaticModeEnabled: boolean, maxPublicationsPerMonth: number | null) =>
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { automaticModeEnabled, maxPublicationsPerMonth },
      });

    it('plano com automação e limite mensal pode comprar', async () => {
      plan(true, 500);
      await expect(service.assertCanBuyPublicationPack('user-1')).resolves.toBeUndefined();
    });

    it('plano sem automação não pode: o pacote nunca seria gasto', async () => {
      plan(false, null);
      await expect(service.assertCanBuyPublicationPack('user-1')).rejects.toThrow(
        'exige um plano com publicação automática',
      );
    });

    it('plano sem limite mensal não precisa de pacote', async () => {
      plan(true, null);
      await expect(service.assertCanBuyPublicationPack('user-1')).rejects.toThrow(
        'não tem limite mensal',
      );
    });

    it('sem assinatura válida não pode', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      await expect(service.assertCanBuyPublicationPack('user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('cota estourada com pacote de posts extras (#557)', () => {
    const overQuota = () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxPublicationsPerMonth: 10, automaticModeEnabled: true },
      });
      prisma.salesPost.count.mockResolvedValue(10);
    };

    it('cota esgotada com saldo: publica e consome 1 do pacote', async () => {
      overQuota();
      prisma.publicationPackCredit.findFirst.mockResolvedValue({ id: 'c1' });
      prisma.publicationPackCredit.updateMany.mockResolvedValue({ count: 1 });

      await expect(service.assertCanPublish('user-1')).resolves.toBeUndefined();

      expect(prisma.publicationPackCredit.updateMany.mock.calls[0][0].data).toEqual({
        remaining: { decrement: 1 },
      });
    });

    it('cota esgotada sem saldo: 403 com a mensagem de sempre', async () => {
      overQuota();
      await expect(service.assertCanPublish('user-1')).rejects.toThrow(
        'Limite de 10 publicações por mês do seu plano atingido',
      );
    });

    it('dentro da cota do plano não toca no saldo', async () => {
      overQuota();
      prisma.salesPost.count.mockResolvedValue(9);
      await service.assertCanPublish('user-1');
      expect(prisma.publicationPackCredit.findFirst).not.toHaveBeenCalled();
    });

    it('o consumo roda no cliente da transação recebido, não no global', async () => {
      overQuota();
      const tx = {
        subscription: { findUnique: prisma.subscription.findUnique },
        salesPost: { count: prisma.salesPost.count },
        publicationPackCredit: {
          findFirst: jest.fn().mockResolvedValue({ id: 'c9' }),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
      };

      await service.assertCanPublish('user-1', tx as never);

      expect(tx.publicationPackCredit.updateMany).toHaveBeenCalled();
      expect(prisma.publicationPackCredit.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('getPublicationUsage', () => {
    it('devolve o consumo do mês e o limite do plano, sem lançar quando passou do limite', async () => {
      prisma.subscription.findUnique.mockResolvedValue({ plan: { maxPublicationsPerMonth: 10 } });
      prisma.salesPost.count.mockResolvedValue(12);

      await expect(service.getPublicationUsage('user-1')).resolves.toEqual({
        used: 12,
        limit: 10,
        extra: 0,
      });
      expect(prisma.salesPost.count.mock.calls[0][0].where).toMatchObject({
        userId: 'user-1',
        status: { notIn: ['DRAFT', 'CANCELED', 'FAILED'] },
      });
    });

    it('sem assinatura ou com plano ilimitado, o limite é nulo', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      prisma.salesPost.count.mockResolvedValue(0);

      await expect(service.getPublicationUsage('user-1')).resolves.toEqual({
        used: 0,
        limit: null,
        extra: 0,
      });
    });
  });

  describe('assertCanPublish', () => {
    it('rejeita sem assinatura ativa', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);

      await expect(service.assertCanPublish('user-1')).rejects.toThrow(ForbiddenException);
      expect(prisma.salesPost.count).not.toHaveBeenCalled();
    });

    it('BR-PUB-003: plano sem automação (FREE ou Iniciante) é recusado, mesmo com assinatura válida', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxPublicationsPerMonth: null, automaticModeEnabled: false },
      });

      await expect(service.assertCanPublish('user-1')).rejects.toThrow(
        'Seu plano não inclui publicação automática',
      );
      expect(prisma.salesPost.count).not.toHaveBeenCalled();
    });

    it('BR-PUB-003: a checagem de automação também vale dentro da transação do compositor', async () => {
      const tx = {
        subscription: {
          findUnique: jest.fn().mockResolvedValue({
            status: 'ACTIVE',
            expiresAt: null,
            plan: { maxPublicationsPerMonth: null, automaticModeEnabled: false },
          }),
        },
        salesPost: { count: jest.fn() },
      };

      await expect(
        service.assertCanPublish('user-1', tx as unknown as PrismaService),
      ).rejects.toThrow(ForbiddenException);
      expect(tx.salesPost.count).not.toHaveBeenCalled();
    });

    it('permite sem limitar quando o plano não define maxPublicationsPerMonth', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxPublicationsPerMonth: null, automaticModeEnabled: true },
      });

      await expect(service.assertCanPublish('user-1')).resolves.toBeUndefined();
      expect(prisma.salesPost.count).not.toHaveBeenCalled();
    });

    it('rejeita quando o volume de publicações do mês já atingiu o limite do plano', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxPublicationsPerMonth: 500, automaticModeEnabled: true },
      });
      prisma.salesPost.count.mockResolvedValue(500);

      await expect(service.assertCanPublish('user-1')).rejects.toThrow(ForbiddenException);
    });

    it('permite quando o volume do mês ainda está abaixo do limite do plano', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxPublicationsPerMonth: 500, automaticModeEnabled: true },
      });
      prisma.salesPost.count.mockResolvedValue(499);

      await expect(service.assertCanPublish('user-1')).resolves.toBeUndefined();
    });

    it('não conta rascunho: a contagem exclui DRAFT, só do usuário e do mês', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxPublicationsPerMonth: 10, automaticModeEnabled: true },
      });
      prisma.salesPost.count.mockResolvedValue(0);

      await service.assertCanPublish('user-1');

      expect(prisma.salesPost.count).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          // #63: rascunho rejeitado (CANCELED) nunca saiu; status novo conta por padrão (regra por exclusão).
          status: { notIn: ['DRAFT', 'CANCELED', 'FAILED'] },
          createdAt: { gte: expect.any(Date) },
        },
      });
    });

    it('envio assistido (#176): ASSISTED consome a cota (a exclusão é só DRAFT, CANCELED e FAILED)', async () => {
      // Contagem real sobre linhas, não só o formato do where: ASSISTED, SENT e SCHEDULED contam; FAILED não (#69).
      const rows = ['DRAFT', 'CANCELED', 'ASSISTED', 'SENT', 'SCHEDULED', 'FAILED'];
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxPublicationsPerMonth: 3, automaticModeEnabled: true },
      });
      prisma.salesPost.count.mockImplementation(
        ({ where }: { where: { status: { notIn: string[] } } }) =>
          Promise.resolve(rows.filter((status) => !where.status.notIn.includes(status)).length),
      );

      // 3 posts contam (ASSISTED, SENT, SCHEDULED): limite 3 já atingido
      await expect(service.assertCanPublish('user-1')).rejects.toThrow(ForbiddenException);

      // sem o ASSISTED seriam 3 e passaria: prova que ele entra na conta
      rows.splice(rows.indexOf('ASSISTED'), 1);
      await expect(service.assertCanPublish('user-1')).resolves.toBeUndefined();
    });

    it('usa o cliente da transação quando informado (checagem sob a trava do composer)', async () => {
      const tx = {
        subscription: {
          findUnique: jest.fn().mockResolvedValue({
            status: 'ACTIVE',
            expiresAt: null,
            plan: { maxPublicationsPerMonth: 1, automaticModeEnabled: true },
          }),
        },
        salesPost: { count: jest.fn().mockResolvedValue(1) },
        // Sem pacote: a cota de 1 já está no teto e nada no saldo para gastar.
        publicationPackCredit: { findFirst: jest.fn().mockResolvedValue(null) },
      };

      await expect(
        service.assertCanPublish('user-1', tx as unknown as PrismaService),
      ).rejects.toThrow(ForbiddenException);

      expect(tx.salesPost.count).toHaveBeenCalledTimes(1);
      expect(prisma.subscription.findUnique).not.toHaveBeenCalled();
      expect(prisma.salesPost.count).not.toHaveBeenCalled();
    });
  });

  describe('assertCanCreateConnection (limite de grupos/canais por plano)', () => {
    const txWith = (
      maxSocialConnections: number | null,
      used = 0,
      subscription: object | null = {},
    ) => {
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        subscription: {
          findUnique: jest.fn().mockResolvedValue(
            subscription === null
              ? null
              : {
                  status: 'ACTIVE',
                  expiresAt: null,
                  plan: { maxSocialConnections },
                  ...subscription,
                },
          ),
        },
        socialConnection: { count: jest.fn().mockResolvedValue(used) },
      };
      return tx;
    };
    const run = (tx: ReturnType<typeof txWith>) =>
      service.assertCanCreateConnection('user-1', tx as unknown as PrismaService);

    it('pega a trava por usuário antes de contar (duas criações simultâneas não furam o teto)', async () => {
      const tx = txWith(3, 0);
      const order: string[] = [];
      tx.$executeRaw.mockImplementation(async () => order.push('trava'));
      tx.socialConnection.count.mockImplementation(async () => {
        order.push('conta');
        return 0;
      });

      await run(tx);

      expect(order).toEqual(['trava', 'conta']);
    });

    it('sem assinatura válida: 403 e não conta', async () => {
      const tx = txWith(3, 0, null);
      await expect(run(tx)).rejects.toThrow('Assinatura ativa necessária');
      expect(tx.socialConnection.count).not.toHaveBeenCalled();
    });

    it('assinatura vencida: 403', async () => {
      const tx = txWith(3, 0, { expiresAt: new Date(Date.now() - 1000) });
      await expect(run(tx)).rejects.toThrow(ForbiddenException);
    });

    it('nulo = ilimitado: libera sem contar', async () => {
      const tx = txWith(null, 999);
      await expect(run(tx)).resolves.toBeUndefined();
      expect(tx.socialConnection.count).not.toHaveBeenCalled();
    });

    it('0 = o plano não conecta nenhum grupo (FREE e Iniciante): mensagem própria, sem contar', async () => {
      const tx = txWith(0, 0);
      await expect(run(tx)).rejects.toThrow('não inclui conexão de grupos ou canais');
      expect(tx.socialConnection.count).not.toHaveBeenCalled();
    });

    it('abaixo do teto libera e acima ou no teto recusa com o número do plano', async () => {
      await expect(run(txWith(3, 2))).resolves.toBeUndefined();
      await expect(run(txWith(3, 3))).rejects.toThrow('Limite de 3 grupos ou canais');
      await expect(run(txWith(3, 7))).rejects.toThrow(ForbiddenException);
    });

    it('conta só as conexões do próprio usuário (todas, ativas ou não)', async () => {
      const tx = txWith(3, 0);
      await run(tx);
      expect(tx.socialConnection.count).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
    });
  });

  describe('assertCanCreateCanvasDesign (limite de artes por plano, BR-CANV-011)', () => {
    const txWith = (
      maxCanvasDesigns: number | null,
      used = 0,
      subscription: object | null = {},
    ) => ({
      $executeRaw: jest.fn().mockResolvedValue(1),
      subscription: {
        findUnique: jest
          .fn()
          .mockResolvedValue(
            subscription === null
              ? null
              : { status: 'ACTIVE', expiresAt: null, plan: { maxCanvasDesigns }, ...subscription },
          ),
      },
      canvasDesign: { count: jest.fn().mockResolvedValue(used) },
    });
    const run = (tx: ReturnType<typeof txWith>) =>
      service.assertCanCreateCanvasDesign('user-1', tx as unknown as PrismaService);

    it('pega a trava por usuário antes de contar', async () => {
      const tx = txWith(3, 0);
      const order: string[] = [];
      tx.$executeRaw.mockImplementation(async () => order.push('trava'));
      tx.canvasDesign.count.mockImplementation(async () => {
        order.push('conta');
        return 0;
      });
      await run(tx);
      expect(order).toEqual(['trava', 'conta']);
    });

    it('sem assinatura válida: 403 e não conta', async () => {
      const tx = txWith(3, 0, null);
      await expect(run(tx)).rejects.toThrow('Assinatura ativa necessária');
      expect(tx.canvasDesign.count).not.toHaveBeenCalled();
    });

    it('nulo = sem limite: libera sem contar', async () => {
      const tx = txWith(null, 999);
      await expect(run(tx)).resolves.toBeUndefined();
      expect(tx.canvasDesign.count).not.toHaveBeenCalled();
    });

    it('no teto: 403 com code CANVAS_PLAN_LIMIT; abaixo libera', async () => {
      await expect(run(txWith(3, 2))).resolves.toBeUndefined();
      await expect(run(txWith(3, 3))).rejects.toMatchObject({
        response: { code: 'CANVAS_PLAN_LIMIT', message: 'Limite de 3 artes do seu plano atingido' },
      });
    });

    it('conta só artes do usuário e não conta modelos', async () => {
      const tx = txWith(3, 0);
      await run(tx);
      expect(tx.canvasDesign.count).toHaveBeenCalledWith({
        where: { userId: 'user-1', isTemplate: false },
      });
    });
  });

  describe('cotas mensais de chat e sugestão de IA do canvas (BR-CHAT-008, BR-CANV-012)', () => {
    interface FakeOpts {
      limit: number | null;
      free?: number | null | 'sem-plano';
      subscription?: boolean;
    }
    // Banco em memória: lock por chave (serializa como o advisory lock) e linhas de uso com data.
    const makeDb = (o: FakeOpts, rows: Date[] = []) => {
      const field = 'maxChatMessagesPerMonth';
      const locks = new Map<string, Promise<void>>();
      const db = {
        rows,
        $executeRaw: jest.fn().mockResolvedValue(1),
        subscription: {
          findUnique: jest.fn().mockResolvedValue(
            o.subscription === false
              ? null
              : {
                  status: 'ACTIVE',
                  expiresAt: null,
                  plan: { [field]: o.limit, maxCanvasAiSuggestionsPerMonth: o.limit },
                },
          ),
        },
        plan: {
          findFirst: jest
            .fn()
            .mockResolvedValue(
              o.free === 'sem-plano'
                ? null
                : { [field]: o.free ?? 3, maxCanvasAiSuggestionsPerMonth: o.free ?? 3 },
            ),
        },
        chatUsage: {
          count: jest.fn(
            async ({ where }: { where: { createdAt: { gte: Date } } }) =>
              rows.filter((d) => d >= where.createdAt.gte).length,
          ),
          create: jest.fn(async () => {
            rows.push(new Date());
            return { id: `u${rows.length}` };
          }),
          deleteMany: jest.fn(async () => {
            rows.pop();
          }),
        },
        canvasAiSuggestionUsage: { count: jest.fn().mockResolvedValue(0), create: jest.fn() },
        $transaction: async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => {
          const prev = locks.get('k') ?? Promise.resolve();
          let release!: () => void;
          locks.set('k', new Promise<void>((r) => (release = r)));
          await prev;
          try {
            return await fn(db);
          } finally {
            release();
          }
        },
      };
      return db;
    };
    const asClient = (d: ReturnType<typeof makeDb>) => d as unknown as PrismaService;
    const monthAgo = () => {
      const n = new Date();
      return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - 1, 15));
    };
    const assert = (d: ReturnType<typeof makeDb>) =>
      service.assertCanChatThisMonth('user-1', asClient(d));

    it('abaixo do limite e no limite exato (n-1 usos libera, n recusa com code e "renova dia 1")', async () => {
      await expect(assert(makeDb({ limit: 3 }, [new Date(), new Date()]))).resolves.toBeUndefined();
      await expect(
        assert(makeDb({ limit: 3 }, [new Date(), new Date(), new Date()])),
      ).rejects.toMatchObject({
        response: { code: 'CHAT_MONTHLY_QUOTA', message: expect.stringContaining('renova dia 1') },
      });
    });

    it('uma acima do limite também recusa', async () => {
      const rows = [new Date(), new Date(), new Date(), new Date()];
      await expect(assert(makeDb({ limit: 3 }, rows))).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('nulo = ilimitado: libera sem contar', async () => {
      const d = makeDb({ limit: null }, [new Date()]);
      await expect(assert(d)).resolves.toBeUndefined();
      expect(d.chatUsage.count).not.toHaveBeenCalled();
    });

    it('limite 0 recusa', async () => {
      await expect(assert(makeDb({ limit: 0 }))).rejects.toMatchObject({
        response: { code: 'CHAT_MONTHLY_QUOTA' },
      });
    });

    it('virada de mês: usos do mês anterior não contam', async () => {
      const d = makeDb({ limit: 1 }, [monthAgo()]);
      await expect(assert(d)).resolves.toBeUndefined();
    });

    it.each([
      [
        '2026-12-31T23:59:59.999Z',
        '2026-12-01T00:00:00.000Z',
        '01/01/2027',
        '2027-01-01T00:00:00.000Z',
      ],
      [
        '2027-01-01T00:00:00.000Z',
        '2027-01-01T00:00:00.000Z',
        '01/02/2027',
        '2027-02-01T00:00:00.000Z',
      ],
    ])('meia-noite UTC em %s: janela começa em %s e renova %s', async (now, start, renews, end) => {
      jest.useFakeTimers({ now: new Date(now) });
      try {
        const d = makeDb({ limit: 1 }, [new Date(now), new Date(now)]);
        await expect(assert(d)).rejects.toMatchObject({
          response: { message: expect.stringContaining(renews) },
        });
        expect(d.chatUsage.count).toHaveBeenCalledWith({
          where: { userId: 'user-1', createdAt: { gte: new Date(start), lt: new Date(end) } },
        });
      } finally {
        jest.useRealTimers();
      }
    });

    it('sem assinatura vale o limite do FREE; sem plano FREE fecha', async () => {
      const full = [new Date(), new Date(), new Date()];
      await expect(
        assert(makeDb({ limit: null, subscription: false, free: 3 }, full)),
      ).rejects.toMatchObject({
        response: { code: 'CHAT_MONTHLY_QUOTA' },
      });
      await expect(
        assert(makeDb({ limit: null, subscription: false, free: 3 }, [new Date()])),
      ).resolves.toBeUndefined();
      await expect(
        assert(makeDb({ limit: null, subscription: false, free: 'sem-plano' })),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('plano FREE é escolhido de forma determinística (MONTHLY primeiro)', async () => {
      const d = makeDb({ limit: null, subscription: false, free: 3 });
      await assert(d);
      expect(d.plan.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { tier: 'FREE', isActive: true },
          orderBy: { billingCycle: 'asc' },
        }),
      );
    });

    it('pega a trava antes de contar e grava depois (assert -> record)', async () => {
      const d = makeDb({ limit: 3 });
      const order: string[] = [];
      d.$executeRaw.mockImplementation(async () => order.push('trava'));
      d.chatUsage.count.mockImplementation(async () => order.push('conta') && 0);
      d.chatUsage.create.mockImplementation(async () => order.push('grava') && { id: 'x' });
      await assert(d);
      await service.recordChatMessage('user-1', asClient(d));
      expect(order).toEqual(['trava', 'conta', 'grava']);
    });

    it('corrida: 10 reservas paralelas com limite 3 passam só 3', async () => {
      const d = makeDb({ limit: 3 });
      Object.assign(service['prisma'], { $transaction: d.$transaction });
      Object.assign(service['prisma'], { chatUsage: d.chatUsage });
      const results = await Promise.allSettled(
        Array.from({ length: 10 }, () => service.reserveChatMessage('user-1')),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
      expect(d.rows).toHaveLength(3);
    });

    it('refund devolve a reserva', async () => {
      const d = makeDb({ limit: 3 });
      Object.assign(service['prisma'], { $transaction: d.$transaction });
      Object.assign(service['prisma'], { chatUsage: d.chatUsage });
      const ticket = await service.reserveChatMessage('user-1');
      await ticket.refund();
      expect(d.chatUsage.deleteMany).toHaveBeenCalledWith({
        where: { id: 'u1', userId: 'user-1' },
      });
    });

    it('sugestão de IA do canvas usa o próprio code e não grava sem vaga', async () => {
      const d = makeDb({ limit: 0 });
      Object.assign(service['prisma'], { $transaction: d.$transaction });
      await expect(service.reserveCanvasAiSuggestion('user-1')).rejects.toMatchObject({
        response: { code: 'CANVAS_AI_QUOTA' },
      });
      expect(d.canvasAiSuggestionUsage.create).not.toHaveBeenCalled();
    });

    it('sugestão de IA do canvas grava e estorna na própria tabela', async () => {
      const d = makeDb({ limit: 1 });
      d.canvasAiSuggestionUsage.create.mockResolvedValue({ id: 'c1' });
      Object.assign(d.canvasAiSuggestionUsage, { deleteMany: jest.fn() });
      Object.assign(service['prisma'], {
        $transaction: d.$transaction,
        canvasAiSuggestionUsage: d.canvasAiSuggestionUsage,
      });
      const ticket = await service.reserveCanvasAiSuggestion('user-1');
      await ticket.refund();
      expect(d.canvasAiSuggestionUsage.create).toHaveBeenCalled();
      expect(
        (d.canvasAiSuggestionUsage as unknown as { deleteMany: jest.Mock }).deleteMany,
      ).toHaveBeenCalledWith({ where: { id: 'c1', userId: 'user-1' } });
      expect(d.chatUsage.create).not.toHaveBeenCalled();
    });

    it('getChatUsage devolve used, limit e resetsAt no dia 1 do próximo mês', async () => {
      const d = makeDb({ limit: 5 }, [new Date()]);
      Object.assign(service['prisma'], d);
      const usage = await service.getChatUsage('user-1');
      expect(usage).toMatchObject({ used: 1, limit: 5 });
      expect(usage.resetsAt.getUTCDate()).toBe(1);
      expect(usage.resetsAt.getTime()).toBeGreaterThan(Date.now());
    });
  });

  describe('assertCanGenerateAffiliateLink com transação (#63)', () => {
    it('usa o cliente da transação quando informado (recontagem sob a trava dos links)', async () => {
      const tx = {
        subscription: {
          findUnique: jest.fn().mockResolvedValue({
            status: 'ACTIVE',
            expiresAt: null,
            plan: { maxAffiliateLinksPerMonth: 20 },
          }),
        },
        affiliateLink: { count: jest.fn().mockResolvedValue(20) },
      };

      await expect(
        service.assertCanGenerateAffiliateLink('user-1', tx as unknown as PrismaService),
      ).rejects.toThrow(ForbiddenException);

      expect(tx.affiliateLink.count).toHaveBeenCalledTimes(1);
      expect(prisma.subscription.findUnique).not.toHaveBeenCalled();
    });
  });

  describe('hasAutomationAccess', () => {
    const sub = (status: string, expiresAt: Date | null, on: boolean) => ({
      status,
      expiresAt,
      plan: { automaticModeEnabled: on },
    });

    it('assinatura v�lida + flag ligada: true', async () => {
      prisma.subscription.findUnique.mockResolvedValue(sub('ACTIVE', null, true));
      await expect(service.hasAutomationAccess('u1')).resolves.toBe(true);
    });

    it('FREE (flag desligada): false', async () => {
      prisma.subscription.findUnique.mockResolvedValue(sub('ACTIVE', null, false));
      await expect(service.hasAutomationAccess('u1')).resolves.toBe(false);
    });

    it('assinatura expirada: false mesmo com flag ligada', async () => {
      prisma.subscription.findUnique.mockResolvedValue(
        sub('ACTIVE', new Date(Date.now() - 1000), true),
      );
      await expect(service.hasAutomationAccess('u1')).resolves.toBe(false);
    });
  });
  describe('hasApiAccess', () => {
    const sub = (
      status: string,
      expiresAt: Date | null,
      apiEnabled: boolean,
      max: number | null,
    ) => ({
      status,
      expiresAt,
      plan: { apiEnabled, maxApiRequestsPerMonth: max },
    });

    it('assinatura vigente + apiEnabled: hasAccess true com o limite do plano', async () => {
      prisma.subscription.findUnique.mockResolvedValue(sub('ACTIVE', null, true, 1000));
      await expect(service.hasApiAccess('u1')).resolves.toEqual({
        hasAccess: true,
        maxApiRequestsPerMonth: 1000,
      });
    });

    it('assinatura vencida (ACTIVE mas expiresAt no passado): hasAccess false', async () => {
      prisma.subscription.findUnique.mockResolvedValue(
        sub('ACTIVE', new Date(Date.now() - 1000), true, 1000),
      );
      await expect(service.hasApiAccess('u1')).resolves.toMatchObject({ hasAccess: false });
    });

    it('status diferente de ACTIVE: hasAccess false mesmo sem expiresAt vencido', async () => {
      prisma.subscription.findUnique.mockResolvedValue(sub('CANCELED', null, true, 1000));
      await expect(service.hasApiAccess('u1')).resolves.toMatchObject({ hasAccess: false });
    });

    it('plano sem apiEnabled: hasAccess false mesmo com assinatura vigente', async () => {
      prisma.subscription.findUnique.mockResolvedValue(sub('ACTIVE', null, false, 1000));
      await expect(service.hasApiAccess('u1')).resolves.toMatchObject({ hasAccess: false });
    });

    it('sem assinatura: hasAccess false e maxApiRequestsPerMonth null', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      await expect(service.hasApiAccess('u1')).resolves.toEqual({
        hasAccess: false,
        maxApiRequestsPerMonth: null,
      });
    });
  });

  describe('assertCanCreateTemplate', () => {
    beforeEach(() => {
      (prisma as unknown as { contentTemplate: { count: jest.Mock } }).contentTemplate = {
        count: jest.fn(),
      };
    });

    it('rejeita sem assinatura ativa', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);

      await expect(service.assertCanCreateTemplate('user-1')).rejects.toThrow(ForbiddenException);
    });

    it('permite sem limitar quando o plano nao define maxContentTemplates', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxContentTemplates: null },
      });

      await expect(service.assertCanCreateTemplate('user-1')).resolves.toBeUndefined();
      expect(
        (prisma as unknown as { contentTemplate: { count: jest.Mock } }).contentTemplate.count,
      ).not.toHaveBeenCalled();
    });

    it('rejeita 403 quando o limite de templates do plano foi atingido', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxContentTemplates: 5 },
      });
      (
        prisma as unknown as { contentTemplate: { count: jest.Mock } }
      ).contentTemplate.count.mockResolvedValue(5);

      await expect(service.assertCanCreateTemplate('user-1')).rejects.toThrow(ForbiddenException);
    });

    it('permite quando ainda esta abaixo do limite', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxContentTemplates: 5 },
      });
      (
        prisma as unknown as { contentTemplate: { count: jest.Mock } }
      ).contentTemplate.count.mockResolvedValue(4);

      await expect(service.assertCanCreateTemplate('user-1')).resolves.toBeUndefined();
    });
  });

  describe('assertCanCreateChannelSignature', () => {
    beforeEach(() => {
      (prisma as unknown as { channelSignature: { count: jest.Mock } }).channelSignature = {
        count: jest.fn(),
      };
    });

    it('rejeita sem assinatura ativa', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);

      await expect(service.assertCanCreateChannelSignature('user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('rejeita 403 quando o limite de assinaturas de canal do plano foi atingido', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxChannelSignatures: 2 },
      });
      (
        prisma as unknown as { channelSignature: { count: jest.Mock } }
      ).channelSignature.count.mockResolvedValue(2);

      await expect(service.assertCanCreateChannelSignature('user-1')).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('permite quando ainda esta abaixo do limite', async () => {
      prisma.subscription.findUnique.mockResolvedValue({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxChannelSignatures: 2 },
      });
      (
        prisma as unknown as { channelSignature: { count: jest.Mock } }
      ).channelSignature.count.mockResolvedValue(1);

      await expect(service.assertCanCreateChannelSignature('user-1')).resolves.toBeUndefined();
    });
  });

  describe('listas de canais (#206)', () => {
    const sub = (plan: Record<string, unknown>, over: Record<string, unknown> = {}) => ({
      status: 'ACTIVE',
      expiresAt: null,
      plan,
      ...over,
    });

    it('assertCanCreateChannelList: abaixo do teto passa; no teto -> 403, contando só as do usuário', async () => {
      prisma.subscription.findUnique.mockResolvedValue(sub({ maxChannelLists: 1 }));
      prisma.channelList.count.mockResolvedValue(0);
      await expect(service.assertCanCreateChannelList('u1')).resolves.toBeUndefined();

      prisma.channelList.count.mockResolvedValue(1);
      await expect(service.assertCanCreateChannelList('u1')).rejects.toThrow(ForbiddenException);
      expect(prisma.channelList.count).toHaveBeenCalledWith({ where: { userId: 'u1' } });
    });

    it('assertCanAddChannelListItem: no teto de itens -> 403, contando os itens da lista do usuário', async () => {
      prisma.subscription.findUnique.mockResolvedValue(sub({ maxChannelListItems: 5 }));
      prisma.channelListItem.count.mockResolvedValue(4);
      await expect(service.assertCanAddChannelListItem('u1', 'l1')).resolves.toBeUndefined();

      prisma.channelListItem.count.mockResolvedValue(5);
      await expect(service.assertCanAddChannelListItem('u1', 'l1')).rejects.toThrow(
        ForbiddenException,
      );
      expect(prisma.channelListItem.count).toHaveBeenCalledWith({
        where: { channelListId: 'l1', channelList: { userId: 'u1' } },
      });
    });

    it('teto nulo = ilimitado (nem consulta a contagem)', async () => {
      prisma.subscription.findUnique.mockResolvedValue(
        sub({ maxChannelLists: null, maxChannelListItems: null }),
      );
      await expect(service.assertCanCreateChannelList('u1')).resolves.toBeUndefined();
      await expect(service.assertCanAddChannelListItem('u1', 'l1')).resolves.toBeUndefined();
      expect(prisma.channelList.count).not.toHaveBeenCalled();
      expect(prisma.channelListItem.count).not.toHaveBeenCalled();
    });

    it('sem assinatura ativa -> 403 nos dois', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);
      await expect(service.assertCanCreateChannelList('u1')).rejects.toThrow(ForbiddenException);
      await expect(service.assertCanAddChannelListItem('u1', 'l1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('assertCanPreviewMarketplace (#79, #209)', () => {
    const sub = (max: number, over: Record<string, unknown> = {}) => ({
      status: 'ACTIVE',
      expiresAt: null,
      plan: { maxMarketplacePreviewsPerMonth: max },
      ...over,
    });
    // count: primeiro o minuto (sem filtro cached), depois o mês (cached=false)
    const counts = (minute: number, month: number) =>
      prisma.marketplacePreviewUsage.count.mockImplementation(({ where }) =>
        Promise.resolve('cached' in where ? month : minute),
      );

    beforeEach(() => {
      prisma.user.findUnique.mockResolvedValue({ isActive: true });
      prisma.subscription.findUnique.mockResolvedValue(sub(20));
      counts(0, 0);
    });

    it('plano com cota 0 recebe 403 sem contar uso', async () => {
      prisma.subscription.findUnique.mockResolvedValue(sub(0));
      await expect(service.assertCanPreviewMarketplace('u1')).rejects.toThrow(ForbiddenException);
      expect(prisma.marketplacePreviewUsage.count).not.toHaveBeenCalled();
    });

    it('sem assinatura válida recebe 403', async () => {
      prisma.subscription.findUnique.mockResolvedValue(sub(20, { status: 'CANCELED' }));
      await expect(service.assertCanPreviewMarketplace('u1')).rejects.toThrow(ForbiddenException);
      prisma.subscription.findUnique.mockResolvedValue(null);
      await expect(service.assertCanPreviewMarketplace('u1')).rejects.toThrow(ForbiddenException);
    });

    it('19 no mês passa; 20 bloqueia com 429, contando só cached=false do usuário', async () => {
      counts(0, 19);
      await expect(service.assertCanPreviewMarketplace('u1')).resolves.toBeUndefined();
      counts(0, 20);
      const err = await service.assertCanPreviewMarketplace('u1').catch((e) => e);
      expect(err.getStatus()).toBe(429);
      const monthCall = prisma.marketplacePreviewUsage.count.mock.calls.find(
        ([a]) => 'cached' in a.where,
      );
      expect(monthCall?.[0].where).toMatchObject({ userId: 'u1', cached: false });
    });

    it('limite por minuto (padrão 10) bloqueia com 429, inclusive cache hit', async () => {
      counts(10, 0);
      const err = await service.assertCanPreviewMarketplace('u1').catch((e) => e);
      expect(err.getStatus()).toBe(429);
      const minuteCall = prisma.marketplacePreviewUsage.count.mock.calls.find(
        ([a]) => !('cached' in a.where),
      );
      expect(minuteCall?.[0].where).toMatchObject({ userId: 'u1' });
    });

    it('recordMarketplacePreview grava só userId, loja e resultado', async () => {
      await service.recordMarketplacePreview('u1', 'AMAZON' as never, {
        cached: false,
        success: true,
      });
      expect(prisma.marketplacePreviewUsage.create).toHaveBeenCalledWith({
        data: { userId: 'u1', marketplace: 'AMAZON', cached: false, success: true },
      });
    });
  });

  describe('revokePaidPlan', () => {
    it('volta a assinatura ao plano FREE ativo, sem expiresAt', async () => {
      prisma.subscription.findUnique.mockResolvedValue({ id: 'sub-1' });
      prisma.plan.findFirst.mockResolvedValue({ id: 'free-plan' });

      await service.revokePaidPlan('user-1');

      expect(prisma.plan.findFirst).toHaveBeenCalledWith({
        where: { tier: 'FREE', isActive: true },
        select: { id: true },
      });
      expect(prisma.subscription.update).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        data: {
          planId: 'free-plan',
          status: 'ACTIVE',
          startedAt: expect.any(Date),
          expiresAt: null,
          cancelAtPeriodEnd: false,
          canceledAt: null,
        },
      });
    });

    it('marca CANCELED quando não há plano FREE cadastrado', async () => {
      prisma.subscription.findUnique.mockResolvedValue({ id: 'sub-1' });
      prisma.plan.findFirst.mockResolvedValue(null);

      await service.revokePaidPlan('user-1');

      expect(prisma.subscription.update).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        data: { status: 'CANCELED', expiresAt: null, cancelAtPeriodEnd: false, canceledAt: null },
      });
    });

    it('não quebra nem cria assinatura quando o usuário não tem assinatura', async () => {
      prisma.subscription.findUnique.mockResolvedValue(null);

      await expect(service.revokePaidPlan('user-1')).resolves.toBeUndefined();

      expect(prisma.subscription.update).not.toHaveBeenCalled();
    });

    it('usa o cliente transacional recebido em vez do cliente padrão', async () => {
      const tx = {
        subscription: {
          findUnique: jest.fn().mockResolvedValue({ id: 'sub-1' }),
          update: jest.fn(),
        },
        plan: { findFirst: jest.fn().mockResolvedValue({ id: 'free-plan' }) },
      };

      await service.revokePaidPlan('user-1', tx as never);

      expect(tx.subscription.update).toHaveBeenCalled();
      expect(prisma.subscription.update).not.toHaveBeenCalled();
    });
  });

  describe('assignFreePlan: teste grátis do cadastro (BR-PAY-002, BR-PAY-022)', () => {
    const withTrialDays = (days: number | undefined) =>
      config.get.mockImplementation((key: string, def?: number) =>
        key === 'SIGNUP_TRIAL_DAYS' ? days : def,
      );

    it('com 7 dias: entra no Profissional mensal, vence em 7 dias e fica marcada como teste', async () => {
      withTrialDays(7);
      prisma.plan.findFirst.mockResolvedValue({ id: 'pro-monthly' });
      const before = Date.now();

      await service.assignFreePlan('user-1');

      expect(prisma.plan.findFirst).toHaveBeenCalledWith({
        where: { tier: 'PRO', billingCycle: 'MONTHLY', isActive: true },
        select: { id: true },
      });
      const args = prisma.subscription.upsert.mock.calls[0][0];
      expect(args.where).toEqual({ userId: 'user-1' });
      // Nunca sobrescreve uma assinatura existente: o teste é um só por conta.
      expect(args.update).toEqual({});
      expect(args.create).toMatchObject({
        userId: 'user-1',
        planId: 'pro-monthly',
        status: 'ACTIVE',
        provider: 'trial',
      });
      const days = (args.create.expiresAt.getTime() - args.create.startedAt.getTime()) / 864e5;
      expect(days).toBe(7);
      expect(args.create.startedAt.getTime()).toBeGreaterThanOrEqual(before);
      expect(args.create.currentPeriodEnd).toEqual(args.create.expiresAt);
    });

    it('com 0 dias: entra direto no FREE, sem vencimento', async () => {
      withTrialDays(0);
      prisma.plan.findFirst.mockResolvedValue({ id: 'free-plan' });

      await service.assignFreePlan('user-1');

      expect(prisma.plan.findFirst).toHaveBeenCalledTimes(1);
      expect(prisma.plan.findFirst).toHaveBeenCalledWith({
        where: { tier: 'FREE', isActive: true },
        select: { id: true },
      });
      const { create } = prisma.subscription.upsert.mock.calls[0][0];
      expect(create).toMatchObject({ planId: 'free-plan', status: 'ACTIVE' });
      expect(create.expiresAt).toBeUndefined();
      expect(create.provider).toBeUndefined();
    });

    it('sem o valor no config: entra no FREE (o padrão 7 vem do schema do env)', async () => {
      withTrialDays(undefined);
      prisma.plan.findFirst.mockResolvedValue({ id: 'free-plan' });

      await service.assignFreePlan('user-1');

      expect(prisma.subscription.upsert.mock.calls[0][0].create.planId).toBe('free-plan');
    });

    it('sem Profissional mensal ativo: cai no FREE', async () => {
      withTrialDays(7);
      prisma.plan.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'free-plan' });

      await service.assignFreePlan('user-1');

      const { create } = prisma.subscription.upsert.mock.calls[0][0];
      expect(create.planId).toBe('free-plan');
      expect(create.expiresAt).toBeUndefined();
    });

    it('sem plano nenhum cadastrado: não cria assinatura', async () => {
      withTrialDays(7);
      prisma.plan.findFirst.mockResolvedValue(null);

      await service.assignFreePlan('user-1');

      expect(prisma.subscription.upsert).not.toHaveBeenCalled();
    });

    it('teste vencido volta ao FREE pelo mesmo job das assinaturas pagas', async () => {
      const now = new Date('2026-12-27T00:00:00Z');
      prisma.subscription.findMany.mockResolvedValue([{ userId: 'trial-user' }]);
      prisma.subscription.findUnique.mockResolvedValue({ id: 'sub' });
      prisma.plan.findFirst.mockResolvedValue({ id: 'free-plan' });

      await expect(service.expireOverdueSubscriptions(now)).resolves.toEqual({ expired: 1 });

      expect(prisma.subscription.updateMany).toHaveBeenCalledWith({
        where: { userId: 'trial-user', status: 'ACTIVE', expiresAt: { lt: now } },
        data: expect.objectContaining({ planId: 'free-plan', status: 'ACTIVE', expiresAt: null }),
      });
    });
  });

  describe('expireOverdueSubscriptions (#93)', () => {
    it('rebaixa só assinaturas pagas ACTIVE vencidas, via revokePaidPlan', async () => {
      const now = new Date('2026-11-24T00:00:00Z');
      prisma.subscription.findMany.mockResolvedValue([{ userId: 'u1' }, { userId: 'u2' }]);
      prisma.subscription.findUnique.mockResolvedValue({ id: 'sub' });
      prisma.plan.findFirst.mockResolvedValue({ id: 'free-plan' });

      await expect(service.expireOverdueSubscriptions(now)).resolves.toEqual({ expired: 2 });

      expect(prisma.subscription.findMany).toHaveBeenCalledWith({
        where: { status: 'ACTIVE', expiresAt: { lt: now }, plan: { tier: { not: 'FREE' } } },
        select: { userId: true },
      });
      // Condicionado no UPDATE: renovação que entrou depois da leitura não é rebaixada.
      expect(prisma.subscription.update).not.toHaveBeenCalled();
      expect(prisma.subscription.updateMany).toHaveBeenCalledTimes(2);
      expect(prisma.subscription.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { userId: 'u1', status: 'ACTIVE', expiresAt: { lt: now } },
          data: expect.objectContaining({ planId: 'free-plan', expiresAt: null }),
        }),
      );
    });

    it('sem vencidas não altera nada', async () => {
      prisma.subscription.findMany.mockResolvedValue([]);
      await expect(service.expireOverdueSubscriptions()).resolves.toEqual({ expired: 0 });
      expect(prisma.subscription.updateMany).not.toHaveBeenCalled();
    });
  });

  describe('plataformas por plano (#307, Fase 2)', () => {
    const subWith = (enabledPlatforms: string[], extra: object = {}) => ({
      status: 'ACTIVE',
      expiresAt: null,
      plan: { enabledPlatforms },
      ...extra,
    });

    it('plano sem DISCORD: usar DISCORD responde 403 e usar TELEGRAM passa', async () => {
      prisma.subscription.findUnique.mockResolvedValue(subWith(['TELEGRAM']));

      await expect(service.assertCanUsePlatform('u1', 'DISCORD')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.assertCanUsePlatform('u1', 'DISCORD')).rejects.toThrow(
        'A plataforma DISCORD não está incluída no seu plano',
      );
      await expect(service.assertCanUsePlatform('u1', 'TELEGRAM')).resolves.toBeUndefined();
    });

    it('plano com DISCORD libera DISCORD', async () => {
      prisma.subscription.findUnique.mockResolvedValue(subWith(['TELEGRAM', 'DISCORD']));

      await expect(service.assertCanUsePlatform('u1', 'DISCORD')).resolves.toBeUndefined();
    });

    it('em lote: uma plataforma fora do plano recusa o conjunto, com uma só consulta', async () => {
      prisma.subscription.findUnique.mockResolvedValue(subWith(['TELEGRAM']));

      await expect(
        service.assertCanUsePlatforms('u1', ['TELEGRAM', 'TELEGRAM', 'DISCORD']),
      ).rejects.toThrow('DISCORD');
      expect(prisma.subscription.findUnique).toHaveBeenCalledTimes(1);
      await expect(service.assertCanUsePlatforms('u1', [])).resolves.toBeUndefined();
    });

    it('lê só a assinatura do próprio usuário', async () => {
      prisma.subscription.findUnique.mockResolvedValue(subWith(['TELEGRAM']));

      await service.getEnabledPlatforms('u1');

      expect(prisma.subscription.findUnique).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'u1' } }),
      );
    });

    it.each([
      ['sem assinatura', null],
      ['assinatura cancelada', subWith(['TELEGRAM'], { status: 'CANCELED' })],
      ['assinatura vencida', subWith(['TELEGRAM'], { expiresAt: new Date(Date.now() - 1000) })],
    ])(
      '%s: não decide por plataforma (getEnabledPlatforms = null, assert passa)',
      async (_n, sub) => {
        prisma.subscription.findUnique.mockResolvedValue(sub);

        await expect(service.getEnabledPlatforms('u1')).resolves.toBeNull();
        await expect(service.assertCanUsePlatform('u1', 'DISCORD')).resolves.toBeUndefined();
      },
    );

    describe('WHATSAPP_ZAPI acompanha WHATSAPP e tem teto diário próprio', () => {
      it('plano com WHATSAPP libera WHATSAPP_ZAPI; sem WHATSAPP, 403', async () => {
        prisma.subscription.findUnique.mockResolvedValue(subWith(['WHATSAPP']));
        await expect(service.assertCanUsePlatform('u1', 'WHATSAPP_ZAPI')).resolves.toBeUndefined();

        prisma.subscription.findUnique.mockResolvedValue(subWith(['TELEGRAM']));
        await expect(service.assertCanUsePlatform('u1', 'WHATSAPP_ZAPI')).rejects.toThrow(
          'A plataforma WHATSAPP_ZAPI não está incluída no seu plano',
        );
      });
    });

    describe('getChannelPacing (#478)', () => {
      const withPacing = (plan: object, extra: object = {}) => ({
        status: 'ACTIVE',
        expiresAt: null,
        plan,
        ...extra,
      });

      it('devolve os limites do plano da assinatura válida', async () => {
        prisma.subscription.findUnique.mockResolvedValue(
          withPacing({ maxPostsPerChannelPerDay: 6, minChannelIntervalMinutes: 30 }),
        );
        await expect(service.getChannelPacing('u1')).resolves.toEqual({
          maxPostsPerDay: 6,
          minIntervalMinutes: 30,
        });
      });

      it('plano sem valor: sem teto diário e intervalo do ambiente (null)', async () => {
        prisma.subscription.findUnique.mockResolvedValue(
          withPacing({ maxPostsPerChannelPerDay: null, minChannelIntervalMinutes: null }),
        );
        await expect(service.getChannelPacing('u1')).resolves.toEqual({
          maxPostsPerDay: null,
          minIntervalMinutes: null,
        });
      });

      it('sem assinatura válida: 0 posts por dia (recusar, nunca "sem limite")', async () => {
        prisma.subscription.findUnique.mockResolvedValue(null);
        await expect(service.getChannelPacing('u1')).resolves.toEqual({
          maxPostsPerDay: 0,
          minIntervalMinutes: null,
        });
      });
    });

    describe('getZapiDailyLimit', () => {
      const withLimit = (limit: number, extra: object = {}) => ({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxZapiSendsPerDay: limit },
        ...extra,
      });

      it('devolve o teto do plano da assinatura válida', async () => {
        prisma.subscription.findUnique.mockResolvedValue(withLimit(60));
        await expect(service.getZapiDailyLimit('u1')).resolves.toBe(60);
      });

      it('sem assinatura, cancelada ou vencida: 0 (recusar, nunca "sem limite")', async () => {
        prisma.subscription.findUnique.mockResolvedValue(null);
        await expect(service.getZapiDailyLimit('u1')).resolves.toBe(0);

        prisma.subscription.findUnique.mockResolvedValue(withLimit(60, { status: 'CANCELED' }));
        await expect(service.getZapiDailyLimit('u1')).resolves.toBe(0);

        prisma.subscription.findUnique.mockResolvedValue(
          withLimit(60, { expiresAt: new Date('2020-01-01') }),
        );
        await expect(service.getZapiDailyLimit('u1')).resolves.toBe(0);
      });

      it('plano que não usa Z-API tem teto 0', async () => {
        prisma.subscription.findUnique.mockResolvedValue(withLimit(0));
        await expect(service.getZapiDailyLimit('u1')).resolves.toBe(0);
      });
    });

    describe('getMonitorLimits (monitor de ofertas)', () => {
      const withLimits = (maxMonitors: number, maxMonitorSources: number, extra: object = {}) => ({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { maxMonitors, maxMonitorSources },
        ...extra,
      });

      it('devolve os tetos do plano da assinatura válida', async () => {
        prisma.subscription.findUnique.mockResolvedValue(withLimits(3, 4));
        await expect(service.getMonitorLimits('u1')).resolves.toEqual({
          maxMonitors: 3,
          maxSources: 4,
        });
      });

      it('sem assinatura, cancelada ou vencida: 0 e 0 (recusar, nunca "sem limite")', async () => {
        const none = { maxMonitors: 0, maxSources: 0 };
        prisma.subscription.findUnique.mockResolvedValue(null);
        await expect(service.getMonitorLimits('u1')).resolves.toEqual(none);

        prisma.subscription.findUnique.mockResolvedValue(withLimits(3, 4, { status: 'CANCELED' }));
        await expect(service.getMonitorLimits('u1')).resolves.toEqual(none);

        prisma.subscription.findUnique.mockResolvedValue(
          withLimits(3, 4, { expiresAt: new Date('2020-01-01') }),
        );
        await expect(service.getMonitorLimits('u1')).resolves.toEqual(none);
      });

      it('plano sem monitor (padrão da migration) tem teto 0', async () => {
        prisma.subscription.findUnique.mockResolvedValue(withLimits(0, 0));
        await expect(service.getMonitorLimits('u1')).resolves.toEqual({
          maxMonitors: 0,
          maxSources: 0,
        });
      });
    });

    describe('assertCanUseOwnBot (BR-CHAN-020)', () => {
      const withOwnBot = (allowOwnBot: boolean, extra: object = {}) => ({
        status: 'ACTIVE',
        expiresAt: null,
        plan: { allowOwnBot },
        ...extra,
      });

      it('plano com a flag libera o bot próprio', async () => {
        prisma.subscription.findUnique.mockResolvedValue(withOwnBot(true));
        await expect(service.assertCanUseOwnBot('u1')).resolves.toBeUndefined();
      });

      it('plano sem a flag (padrão da migration) recusa com 403', async () => {
        prisma.subscription.findUnique.mockResolvedValue(withOwnBot(false));
        await expect(service.assertCanUseOwnBot('u1')).rejects.toBeInstanceOf(ForbiddenException);
      });

      it('sem assinatura, cancelada ou vencida recusa, mesmo com a flag no plano', async () => {
        prisma.subscription.findUnique.mockResolvedValue(null);
        await expect(service.assertCanUseOwnBot('u1')).rejects.toBeInstanceOf(ForbiddenException);

        prisma.subscription.findUnique.mockResolvedValue(withOwnBot(true, { status: 'CANCELED' }));
        await expect(service.assertCanUseOwnBot('u1')).rejects.toBeInstanceOf(ForbiddenException);

        prisma.subscription.findUnique.mockResolvedValue(
          withOwnBot(true, { expiresAt: new Date('2020-01-01') }),
        );
        await expect(service.assertCanUseOwnBot('u1')).rejects.toBeInstanceOf(ForbiddenException);
      });
    });

    describe('WHATSAPP_ASSISTED acompanha WHATSAPP (#176, sem backfill)', () => {
      it('plano com WHATSAPP libera WHATSAPP_ASSISTED, mesmo sem o valor na lista da coluna', async () => {
        prisma.subscription.findUnique.mockResolvedValue(subWith(['TELEGRAM', 'WHATSAPP']));

        const enabled = await service.getEnabledPlatforms('u1');

        expect(enabled?.has('WHATSAPP_ASSISTED')).toBe(true);
        await expect(
          service.assertCanUsePlatform('u1', 'WHATSAPP_ASSISTED'),
        ).resolves.toBeUndefined();
        await expect(
          service.assertCanUsePlatforms('u1', ['TELEGRAM', 'WHATSAPP_ASSISTED']),
        ).resolves.toBeUndefined();
      });

      it('plano sem WHATSAPP não libera WHATSAPP_ASSISTED (403, como o WHATSAPP)', async () => {
        prisma.subscription.findUnique.mockResolvedValue(subWith(['TELEGRAM', 'DISCORD']));

        const enabled = await service.getEnabledPlatforms('u1');

        expect(enabled?.has('WHATSAPP_ASSISTED')).toBe(false);
        await expect(service.assertCanUsePlatform('u1', 'WHATSAPP_ASSISTED')).rejects.toThrow(
          'A plataforma WHATSAPP_ASSISTED não está incluída no seu plano',
        );
      });

      it('o mapeamento não libera WHATSAPP quando só WHATSAPP_ASSISTED está na lista (não é bidirecional)', async () => {
        prisma.subscription.findUnique.mockResolvedValue(subWith(['WHATSAPP_ASSISTED']));

        const enabled = await service.getEnabledPlatforms('u1');

        expect(enabled?.has('WHATSAPP')).toBe(false);
        expect(enabled?.has('WHATSAPP_ASSISTED')).toBe(true);
      });

      it('o padrão atual de planos (todas as 13 plataformas antigas) libera a nova plataforma', async () => {
        const legacy = Object.values(SocialPlatform).filter((p) => p !== 'WHATSAPP_ASSISTED');
        prisma.subscription.findUnique.mockResolvedValue(subWith(legacy));

        await expect(
          service.assertCanUsePlatform('u1', 'WHATSAPP_ASSISTED'),
        ).resolves.toBeUndefined();
      });

      it('sem assinatura válida continua sem decidir (null)', async () => {
        prisma.subscription.findUnique.mockResolvedValue(null);

        await expect(service.getEnabledPlatforms('u1')).resolves.toBeNull();
      });
    });

    it('o padrão da coluna no schema libera TODAS as plataformas que não acompanham outra (nenhum plano restringe hoje)', () => {
      const schema = readFileSync(join(__dirname, '../../../../prisma/schema.prisma'), 'utf-8');
      const match = /enabledPlatforms\s+SocialPlatform\[\]\s+@default\(\[([^\]]*)\]\)/.exec(schema);

      expect(match).not.toBeNull();
      const defaults = (match?.[1] ?? '')
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
        .sort();
      // WHATSAPP_ASSISTED (#176) não está no padrão da coluna: o PlanAccessService a libera junto com WHATSAPP.
      const followers = Object.keys(PLATFORMS_THAT_FOLLOW);
      expect(defaults).toEqual(
        Object.values(SocialPlatform)
          .filter((platform) => !followers.includes(platform))
          .sort(),
      );
    });
  });

  describe('assertCanActivateBot (bots prontos ativos, #578)', () => {
    const txWith = (maxActiveBots: number, used = 0, status = 'ACTIVE') => ({
      $executeRaw: jest.fn().mockResolvedValue(1),
      subscription: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ status, expiresAt: null, plan: { maxActiveBots } }),
      },
      campaign: { count: jest.fn().mockResolvedValue(used) },
    });
    const run = (tx: ReturnType<typeof txWith>) =>
      service.assertCanActivateBot('user-1', tx as unknown as PrismaService);

    it('plano com 0 bots: 403 sem contar', async () => {
      const tx = txWith(0);
      await expect(run(tx)).rejects.toThrow('Seu plano não inclui bots prontos');
      expect(tx.campaign.count).not.toHaveBeenCalled();
    });

    it('assinatura inválida: 403', async () => {
      await expect(run(txWith(3, 0, 'CANCELED'))).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('teto atingido: 403; conta só campanhas de bot em ACTIVE ou DRAFT, sob a trava', async () => {
      const tx = txWith(2, 2);
      await expect(run(tx)).rejects.toThrow('Limite de 2 bots ativos do seu plano atingido');
      expect(tx.$executeRaw).toHaveBeenCalled();
      expect(tx.campaign.count).toHaveBeenCalledWith({
        where: {
          userId: 'user-1',
          botTemplateId: { not: null },
          status: { in: ['ACTIVE', 'DRAFT'] },
        },
      });
    });

    it('abaixo do teto: passa', async () => {
      await expect(run(txWith(2, 1))).resolves.toBeUndefined();
    });

    it('ativação de rascunho conta só os ACTIVE', async () => {
      const tx = txWith(2, 1);
      await service.assertCanActivateBot('user-1', tx as unknown as PrismaService, ['ACTIVE']);
      expect(tx.campaign.count).toHaveBeenCalledWith({
        where: { userId: 'user-1', botTemplateId: { not: null }, status: { in: ['ACTIVE'] } },
      });
    });
  });

  describe('getBotUsage (galeria de bots, #580)', () => {
    const usageWith = (sub: unknown, used: number) => {
      const db = {
        subscription: { findUnique: jest.fn().mockResolvedValue(sub) },
        campaign: { count: jest.fn().mockResolvedValue(used) },
      };
      return new PlanAccessService(
        db as unknown as PrismaService,
        config as unknown as ConfigService,
      );
    };

    it('assinatura válida: devolve usados e o teto do plano', async () => {
      const svc = usageWith({ status: 'ACTIVE', expiresAt: null, plan: { maxActiveBots: 3 } }, 2);
      await expect(svc.getBotUsage('user-1')).resolves.toEqual({ used: 2, limit: 3 });
    });

    it('sem assinatura válida: teto 0, nunca o do plano', async () => {
      const svc = usageWith({ status: 'CANCELED', expiresAt: null, plan: { maxActiveBots: 3 } }, 1);
      await expect(svc.getBotUsage('user-1')).resolves.toEqual({ used: 1, limit: 0 });
    });
  });
});
