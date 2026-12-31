// QA com banco REAL (migrations aplicadas). Só roda com QA_REAL_DB_URL apontando para um Postgres descartável:
//   QA_REAL_DB_URL=postgresql://postgres:x@127.0.0.1:55433/postgres yarn test offer-monitor.realdb
import { PrismaPg } from '@prisma/adapter-pg';
import { ConflictException } from '@nestjs/common';
import { PrismaClient } from '../../../../generated/prisma/client';
import { CredentialCryptoService } from '../../shared/crypto/credential-crypto.service';
import { assertConnectionNotInUse } from '../../shared/prisma/connection-usage';
import { PrismaService } from '../../shared/prisma/prisma.service';
import { NewMonitor } from '../domain/monitor.types';
import { PrismaConnectionGateway } from './prisma-connection.gateway';
import { PrismaMonitorRepository } from './prisma-monitor.repository';
import { PrismaOfferRepository } from './prisma-offer.repository';

const url = process.env.QA_REAL_DB_URL;
const d = url ? describe : describe.skip;

/** Cifra reversível só para o teste; o que importa é que a coluna NÃO guarde o texto em claro. */
const crypto = {
  encrypt: (text: string) => `enc:${Buffer.from(text).toString('base64')}`,
  decrypt: (text: string) => Buffer.from(text.replace(/^enc:/, ''), 'base64').toString('utf8'),
} as unknown as CredentialCryptoService;

d('offer-monitor (banco real)', () => {
  let prisma: PrismaClient;
  let monitors: PrismaMonitorRepository;
  let offers: PrismaOfferRepository;
  const tag = `qa${Date.now()}`;
  let seq = 0;

  const mkUser = () =>
    prisma.user.create({ data: { name: `${tag}-${seq}`, email: `${tag}-${seq++}@qa.test` } });
  const mkConnection = (userId: string, platform: 'TELEGRAM' | 'WHATSAPP_ZAPI' = 'TELEGRAM') =>
    prisma.socialConnection.create({
      data: { userId, platform, label: 'canal', credential: 'segredo-cifrado' },
    });
  const baseMonitor = (
    userId: string,
    destinationConnectionId: string,
    over: Partial<NewMonitor> = {},
  ): NewMonitor => ({
    userId,
    name: 'Ofertas',
    destinationConnectionId,
    intervalSeconds: 600,
    windowStartHour: 8,
    windowEndHour: 22,
    minDiscountPct: 10,
    keywords: ['perfume', 'tênis'],
    stores: ['SHOPEE', 'AMAZON'],
    sources: [{ kind: 'WHATSAPP_GROUP', groupId: `${tag}-g1-group` }],
    ...over,
  });
  const setup = async (over: Partial<NewMonitor> = {}) => {
    const user = await mkUser();
    const conn = await mkConnection(user.id);
    const monitor = await monitors.create(baseMonitor(user.id, conn.id, over));
    return { user, conn, monitor };
  };

  beforeAll(() => {
    prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
    const service = prisma as unknown as PrismaService;
    monitors = new PrismaMonitorRepository(service);
    offers = new PrismaOfferRepository(service);
  });
  afterAll(async () => {
    await prisma.$disconnect();
  });

  describe('monitor', () => {
    it('cria ATIVO com as fontes e lê de volta com a plataforma do destino (arrays de enum incluídos)', async () => {
      const { monitor, user } = await setup();
      expect(monitor).toMatchObject({
        userId: user.id,
        status: 'ACTIVE',
        destinationPlatform: 'TELEGRAM',
        keywords: ['perfume', 'tênis'],
        stores: ['SHOPEE', 'AMAZON'],
        consecutiveFailures: 0,
        lastTickAt: null,
      });
      expect(monitor.sources).toHaveLength(1);
      expect(monitor.sources[0]).toMatchObject({ kind: 'WHATSAPP_GROUP', status: 'ACTIVE' });
    });

    it('escopo do dono: outro usuário não lê, não pausa, não apaga e não vê na lista', async () => {
      const { monitor, user } = await setup();
      const stranger = await mkUser();
      expect(await monitors.findOwned(stranger.id, monitor.id)).toBeNull();
      expect(await monitors.setStatus(stranger.id, monitor.id, 'PAUSED')).toBe(false);
      expect(await monitors.remove(stranger.id, monitor.id)).toBe(false);
      expect(await monitors.listByUser(stranger.id)).toEqual([]);
      expect((await monitors.findOwned(user.id, monitor.id))?.status).toBe('ACTIVE');
      expect(await monitors.countByUser(user.id)).toBe(1);
    });

    it('escrita sem escopo é recusada na hora (undefined no where viraria "todos")', async () => {
      await expect(monitors.setStatus('', 'x', 'PAUSED')).rejects.toThrow('obrigatórios');
      await expect(monitors.remove('u', '')).rejects.toThrow('obrigatórios');
      await expect(monitors.findOwned('', '')).rejects.toThrow('obrigatórios');
    });

    it('retomar zera as falhas seguidas; pausar não mexe nelas', async () => {
      const { monitor, user } = await setup();
      await monitors.recordOutcome(monitor.id, { consecutiveFailures: 2, trip: false });
      await monitors.setStatus(user.id, monitor.id, 'PAUSED');
      expect((await monitors.findOwned(user.id, monitor.id))?.consecutiveFailures).toBe(2);
      await monitors.setStatus(user.id, monitor.id, 'ACTIVE');
      expect((await monitors.findOwned(user.id, monitor.id))?.consecutiveFailures).toBe(0);
    });

    it('disjuntor: trip pausa o monitor (PAUSED_BY_GUARD)', async () => {
      const { monitor, user } = await setup();
      await monitors.recordOutcome(monitor.id, { consecutiveFailures: 3, trip: true });
      expect(await monitors.findOwned(user.id, monitor.id)).toMatchObject({
        status: 'PAUSED_BY_GUARD',
        consecutiveFailures: 3,
      });
    });

    it('claimTick: com 2 instâncias em paralelo, exatamente UMA ganha o ciclo', async () => {
      const { monitor } = await setup();
      const now = new Date();
      const results = await Promise.all([
        monitors.claimTick(monitor.id, null, now),
        monitors.claimTick(monitor.id, null, now),
        monitors.claimTick(monitor.id, null, now),
      ]);
      expect(results.filter(Boolean)).toHaveLength(1);
      // com o `lastTickAt` antigo (null), ninguém mais reivindica; com o novo, sim
      expect(await monitors.claimTick(monitor.id, null, new Date())).toBe(false);
      expect(await monitors.claimTick(monitor.id, now, new Date(now.getTime() + 1000))).toBe(true);
    });

    it('claimTick não reivindica monitor pausado', async () => {
      const { monitor, user } = await setup();
      await monitors.setStatus(user.id, monitor.id, 'PAUSED');
      expect(await monitors.claimTick(monitor.id, null, new Date())).toBe(false);
    });

    it('listActive traz só ATIVOS, os que nunca rodaram primeiro', async () => {
      const a = await setup();
      const b = await setup();
      await monitors.claimTick(a.monitor.id, null, new Date());
      await monitors.setStatus(b.user.id, b.monitor.id, 'PAUSED');
      const active = (await monitors.listActive(5000)).map((m) => m.id);
      expect(active).toContain(a.monitor.id);
      expect(active).not.toContain(b.monitor.id);
    });

    it('findByGroupSource: só do usuário, só ativo, só aquele grupo', async () => {
      const groupId = `${tag}-alvo-group`;
      const mine = await setup({ sources: [{ kind: 'WHATSAPP_GROUP', groupId }] });
      const paused = await setup({ sources: [{ kind: 'WHATSAPP_GROUP', groupId }] });
      await monitors.setStatus(paused.user.id, paused.monitor.id, 'PAUSED');
      const stranger = await mkUser();
      expect((await monitors.findByGroupSource(mine.user.id, groupId)).map((m) => m.id)).toEqual([
        mine.monitor.id,
      ]);
      expect(await monitors.findByGroupSource(stranger.id, groupId)).toEqual([]);
      expect(await monitors.findByGroupSource(paused.user.id, groupId)).toEqual([]);
      expect(await monitors.findByGroupSource(mine.user.id, 'outro-grupo-xyz')).toEqual([]);
      expect(await monitors.findByGroupSource('', groupId)).toEqual([]);
    });

    it('listDueScanSources: vencidas e ativas; fora as recentes, as bloqueadas e as de monitor pausado', async () => {
      const page = (n: string) => ({
        kind: 'PAGE_SCAN' as const,
        url: `https://${tag}-${n}.exemplo.com/ofertas`,
      });
      const fresh = await setup({ sources: [page('nova')] });
      const recent = await setup({ sources: [page('recente')] });
      const blocked = await setup({ sources: [page('bloqueada')] });
      const pausedM = await setup({ sources: [page('pausado')] });
      const now = new Date();
      await monitors.updateSource(recent.monitor.sources[0]!.id, { lastRunAt: now });
      await monitors.updateSource(blocked.monitor.sources[0]!.id, {
        status: 'BLOCKED_BY_SITE',
        lastError: 'BLOCKED',
      });
      await monitors.setStatus(pausedM.user.id, pausedM.monitor.id, 'PAUSED');

      const due = await monitors.listDueScanSources(new Date(now.getTime() - 15 * 60_000), 5000);
      const urls = due.map((x) => x.url);
      expect(urls).toContain(`https://${tag}-nova.exemplo.com/ofertas`);
      expect(urls).not.toContain(`https://${tag}-recente.exemplo.com/ofertas`);
      expect(urls).not.toContain(`https://${tag}-bloqueada.exemplo.com/ofertas`);
      expect(urls).not.toContain(`https://${tag}-pausado.exemplo.com/ofertas`);
      expect(due.find((x) => x.sourceId === fresh.monitor.sources[0]!.id)?.monitor.id).toBe(
        fresh.monitor.id,
      );
    });

    it('updateSource grava status, código de erro e horário', async () => {
      const { monitor, user } = await setup({
        sources: [{ kind: 'PAGE_SCAN', url: `https://${tag}-u.exemplo.com/x` }],
      });
      const at = new Date();
      await monitors.updateSource(monitor.sources[0]!.id, {
        status: 'BLOCKED_BY_SITE',
        lastError: 'ROBOTS_DISALLOW',
        lastRunAt: at,
      });
      expect((await monitors.findOwned(user.id, monitor.id))?.sources[0]).toMatchObject({
        status: 'BLOCKED_BY_SITE',
        lastError: 'ROBOTS_DISALLOW',
        lastRunAt: at,
      });
    });
  });

  describe('ofertas', () => {
    const offer = (hash: string, over = {}) => ({
      dedupeHash: hash,
      url: `https://loja.com/${hash}`,
      expiresAt: new Date(Date.now() + 3_600_000),
      ...over,
    });

    it('fila: enfileira, lista só QUEUED em ordem de chegada e descarta com motivo', async () => {
      const { monitor } = await setup();
      await offers.enqueue(monitor.id, offer('a'));
      await offers.enqueue(monitor.id, offer('b'));
      const queued = await offers.listQueued(monitor.id);
      expect(queued.map((o) => o.url)).toEqual(['https://loja.com/a', 'https://loja.com/b']);
      await offers.discard([queued[0]!.id], 'QUEUE_FULL');
      expect((await offers.listQueued(monitor.id)).map((o) => o.url)).toEqual([
        'https://loja.com/b',
      ]);
      const recent = await offers.listRecent(monitor.id, 10);
      expect(recent.find((o) => o.url.endsWith('/a'))).toMatchObject({
        status: 'DISCARDED',
        discardReason: 'QUEUE_FULL',
      });
    });

    it('descartar e publicar só valem para oferta ainda QUEUED (nunca desfaz um estado final)', async () => {
      const { monitor } = await setup();
      await offers.enqueue(monitor.id, offer('c'));
      const id = (await offers.listQueued(monitor.id))[0]!.id;
      const at = new Date();
      await offers.markPublished(id, 'post-1', at);
      await offers.discard([id], 'EXPIRED');
      await offers.markPublished(id, 'post-2', new Date());
      const row = (await offers.listRecent(monitor.id, 10)).find((o) => o.id === id);
      expect(row).toMatchObject({
        status: 'PUBLISHED',
        salesPostId: 'post-1',
        discardReason: null,
      });
    });

    it('discard com lista vazia não faz nada', async () => {
      await expect(offers.discard([], 'EXPIRED')).resolves.toBeUndefined();
    });

    it('latestSeenAt: considera fila e publicadas, ignora descartadas, é por monitor', async () => {
      const a = await setup();
      const b = await setup();
      expect(await offers.latestSeenAt(a.monitor.id, 'h1')).toBeNull();
      await offers.enqueue(a.monitor.id, offer('h1'));
      expect(await offers.latestSeenAt(a.monitor.id, 'h1')).toBeInstanceOf(Date);
      expect(await offers.latestSeenAt(b.monitor.id, 'h1')).toBeNull();
      const id = (await offers.listQueued(a.monitor.id))[0]!.id;
      await offers.discard([id], 'EXPIRED');
      expect(await offers.latestSeenAt(a.monitor.id, 'h1')).toBeNull();
    });

    it('countByStatus conta por estado dentro da janela', async () => {
      const { monitor } = await setup();
      await offers.enqueue(monitor.id, offer('d1'));
      await offers.enqueue(monitor.id, offer('d2'));
      const first = (await offers.listQueued(monitor.id))[0]!.id;
      await offers.discard([first], 'EXPIRED');
      expect(await offers.countByStatus(monitor.id, new Date(Date.now() - 60_000))).toEqual({
        QUEUED: 1,
        DISCARDED: 1,
      });
      expect(await offers.countByStatus(monitor.id, new Date(Date.now() + 60_000))).toEqual({});
    });

    it('retenção apaga só as mais velhas que o corte', async () => {
      const { monitor } = await setup();
      await offers.enqueue(monitor.id, offer('velha'));
      await offers.enqueue(monitor.id, offer('nova'));
      await prisma.monitorOffer.updateMany({
        where: { monitorId: monitor.id, dedupeHash: 'velha' },
        data: { createdAt: new Date(Date.now() - 40 * 86_400_000) },
      });
      const removed = await offers.deleteOlderThan(new Date(Date.now() - 30 * 86_400_000));
      expect(removed).toBeGreaterThanOrEqual(1);
      expect((await offers.listRecent(monitor.id, 10)).map((o) => o.url)).toEqual([
        'https://loja.com/nova',
      ]);
    });
  });

  describe('cascata e integridade', () => {
    it('apagar o monitor apaga a fila e as fontes', async () => {
      const { monitor, user } = await setup();
      await offers.enqueue(monitor.id, {
        dedupeHash: 'x',
        url: 'https://loja.com/x',
        expiresAt: new Date(Date.now() + 1000),
      });
      expect(await monitors.remove(user.id, monitor.id)).toBe(true);
      expect(await prisma.monitorOffer.count({ where: { monitorId: monitor.id } })).toBe(0);
      expect(await prisma.offerMonitorSource.count({ where: { monitorId: monitor.id } })).toBe(0);
    });

    it('apagar o usuário apaga monitores (LGPD: nada fica órfão)', async () => {
      const { user } = await setup();
      await prisma.user.delete({ where: { id: user.id } });
      expect(await prisma.offerMonitor.count({ where: { userId: user.id } })).toBe(0);
    });

    it('conexão usada por monitor ATIVO não pode ser removida (409); pausado ou de outro usuário não bloqueia', async () => {
      const { conn, user, monitor } = await setup();
      const stranger = await mkUser();
      const service = prisma as unknown as PrismaService;
      await expect(assertConnectionNotInUse(service, user.id, conn.id)).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(
        assertConnectionNotInUse(service, stranger.id, conn.id),
      ).resolves.toBeUndefined();
      await monitors.setStatus(user.id, monitor.id, 'PAUSED');
      await expect(assertConnectionNotInUse(service, user.id, conn.id)).resolves.toBeUndefined();
    });
  });

  describe('conta desativada (BR-USER-004)', () => {
    it('monitor dela não é lido pelo agendador, pela escuta de grupo nem pela varredura', async () => {
      const groupId = `${tag}-off-group`;
      const { user, monitor } = await setup({
        sources: [
          { kind: 'WHATSAPP_GROUP', groupId },
          { kind: 'PAGE_SCAN', url: 'https://loja.com/ofertas' },
        ],
      });
      const seen = async () => ({
        tick: (await monitors.listActive(1000)).some((m) => m.id === monitor.id),
        group: (await monitors.findByGroupSource(user.id, groupId)).length > 0,
        groupIds: (await monitors.listActiveGroupIds(user.id)).length > 0,
        users: (await monitors.listUsersWithActiveGroups(1000)).includes(user.id),
        scan: (await monitors.listDueScanSources(new Date(), 1000)).some(
          (s) => s.monitor.id === monitor.id,
        ),
      });

      expect(await seen()).toEqual({
        tick: true,
        group: true,
        groupIds: true,
        users: true,
        scan: true,
      });
      await prisma.user.update({ where: { id: user.id }, data: { isActive: false } });
      expect(await seen()).toEqual({
        tick: false,
        group: false,
        groupIds: false,
        users: false,
        scan: false,
      });
    });
  });

  describe('destino (conexão)', () => {
    it('só devolve conexão ATIVA do próprio usuário; de outro, inexistente ou inativa é null', async () => {
      const gateway = new PrismaConnectionGateway(prisma as unknown as PrismaService, crypto);
      const user = await mkUser();
      const stranger = await mkUser();
      const conn = await mkConnection(user.id);
      expect(await gateway.findOwnedActive(user.id, conn.id)).toEqual({
        id: conn.id,
        platform: 'TELEGRAM',
        groupId: null,
      });
      expect(await gateway.findOwnedActive(stranger.id, conn.id)).toBeNull();
      await prisma.socialConnection.update({ where: { id: conn.id }, data: { isActive: false } });
      expect(await gateway.findOwnedActive(user.id, conn.id)).toBeNull();
    });

    it('destino Z-API devolve o id do grupo da credencial decifrada (para barrar origem = destino)', async () => {
      const gateway = new PrismaConnectionGateway(prisma as unknown as PrismaService, crypto);
      const user = await mkUser();
      const credential = JSON.stringify({
        channelId: 'ABCDEFGH12345678',
        groupId: '120363000000000099@g.us',
        adminDeclaredAt: new Date().toISOString(),
      });
      const conn = await prisma.socialConnection.create({
        data: {
          userId: user.id,
          platform: 'WHATSAPP_ZAPI',
          label: 'wa',
          credential: crypto.encrypt(credential),
        },
      });
      expect(await gateway.findOwnedActive(user.id, conn.id)).toEqual({
        id: conn.id,
        platform: 'WHATSAPP_ZAPI',
        groupId: '120363000000000099@g.us',
      });
    });
  });
});
