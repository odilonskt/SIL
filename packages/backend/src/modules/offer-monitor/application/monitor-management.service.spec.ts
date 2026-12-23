import { egressDns } from '../../shared/http/egress-guard';
import { CreateMonitorInput, MonitorManagementService } from './monitor-management.service';
import { MonitorLimitsService } from './monitor-limits.service';
import { AbuseGuardService } from './abuse-guard.service';
import { GroupListeningService } from './group-listening.service';
import { NOON } from '../testing/fixtures';
import {
  FakeAbuseLedger,
  FakeAudit,
  FakeConnections,
  FakeConsent,
  FakeMonitorRepo,
  FakeOfferRepo,
  FakePlans,
  FakePolicy,
} from '../testing/in-memory';

describe('MonitorManagementService (casos de uso do dono)', () => {
  let monitors: FakeMonitorRepo;
  let offers: FakeOfferRepo;
  let connections: FakeConnections;
  let consent: FakeConsent;
  let plans: FakePlans;
  let audit: FakeAudit;
  let service: MonitorManagementService;
  const listening = { refresh: jest.fn() } as unknown as GroupListeningService;

  const input = (over: Partial<CreateMonitorInput> = {}): CreateMonitorInput => ({
    name: 'Ofertas Tech',
    destinationConnectionId: 'c-telegram',
    intervalSeconds: 600,
    windowStartHour: 8,
    windowEndHour: 22,
    minDiscountPct: 0,
    keywords: [],
    stores: [],
    sources: [{ kind: 'PAGE_SCAN', url: 'https://blog.exemplo.com/ofertas' }],
    acceptedRisk: true,
    ...over,
  });

  beforeEach(() => {
    jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: '93.184.216.34' }]);
    monitors = new FakeMonitorRepo();
    offers = new FakeOfferRepo();
    connections = new FakeConnections();
    connections.add('u1', { id: 'c-telegram', platform: 'TELEGRAM', groupId: null });
    connections.add('u1', {
      id: 'c-zapi',
      platform: 'WHATSAPP_ZAPI',
      groupId: '120363000000000001-group',
    });
    connections.add('u2', { id: 'c-of-u2', platform: 'TELEGRAM', groupId: null });
    consent = new FakeConsent();
    plans = new FakePlans();
    audit = new FakeAudit();
    const policy = new FakePolicy();
    const abuse = new AbuseGuardService(new FakeAbuseLedger(), policy, audit);
    service = new MonitorManagementService(
      monitors,
      offers,
      connections,
      consent,
      plans,
      new MonitorLimitsService(policy, plans, monitors, abuse),
      abuse,
      audit,
      policy,
      listening,
    );
  });

  afterEach(() => jest.restoreAllMocks());

  describe('create', () => {
    it('cria o monitor ATIVO, escopado ao usuário, e audita sem dados do monitor', async () => {
      const created = await service.create('u1', input());
      expect(created).toMatchObject({ userId: 'u1', status: 'ACTIVE' });
      expect(audit.records).toEqual([
        { action: 'MONITOR_CREATED', entityId: created.id, userId: 'u1' },
        { action: 'MONITOR_RISK_ACCEPTED', entityId: created.id, userId: 'u1' },
      ]);
    });

    it.each([undefined, false])('sem aceitar os riscos (%s): 400', async (acceptedRisk) => {
      await expect(service.create('u1', input({ acceptedRisk }))).rejects.toMatchObject({
        status: 400,
      });
      expect(monitors.monitors.size).toBe(0);
      expect(audit.records).toEqual([]);
    });

    it('plano sem monitor (teto 0, o padrão da migration): 403', async () => {
      plans.limits = { maxMonitors: 0, maxSources: 0 };
      await expect(service.create('u1', input())).rejects.toMatchObject({ status: 403 });
      expect(monitors.monitors.size).toBe(0);
    });

    it('acima do teto de monitores do plano: 403', async () => {
      plans.limits = { maxMonitors: 1, maxSources: 5 };
      await service.create('u1', input());
      await expect(service.create('u1', input())).rejects.toMatchObject({ status: 403 });
    });

    it('o teto de monitores é por usuário: outro usuário não é afetado', async () => {
      plans.limits = { maxMonitors: 1, maxSources: 5 };
      await service.create('u1', input());
      await expect(
        service.create('u2', input({ destinationConnectionId: 'c-of-u2' })),
      ).resolves.toBeDefined();
    });

    it('fontes acima do teto do plano: 403', async () => {
      plans.limits = { maxMonitors: 3, maxSources: 1 };
      const sources = [
        { kind: 'PAGE_SCAN' as const, url: 'https://a.exemplo.com/x' },
        { kind: 'PAGE_SCAN' as const, url: 'https://b.exemplo.com/y' },
      ];
      await expect(service.create('u1', input({ sources }))).rejects.toMatchObject({ status: 403 });
    });

    it('conta inativa: recusa antes de qualquer coisa', async () => {
      plans.active = false;
      await expect(service.create('u1', input())).rejects.toThrow('conta inativa');
    });

    it('destino de OUTRO usuário responde 404, igual a inexistente', async () => {
      await expect(
        service.create('u1', input({ destinationConnectionId: 'c-of-u2' })),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        service.create('u1', input({ destinationConnectionId: 'nao-existe' })),
      ).rejects.toMatchObject({ status: 404 });
    });

    describe('piso anti-banimento do intervalo', () => {
      it('destino Telegram: abaixo de 300 s é recusado', async () => {
        await expect(service.create('u1', input({ intervalSeconds: 120 }))).rejects.toThrow(
          /300 segundos/,
        );
        expect(await service.create('u1', input({ intervalSeconds: 300 }))).toBeDefined();
      });

      it('destino WhatsApp: 5 min (300 s) é recusado, o piso é 360 s', async () => {
        const whatsapp = input({ destinationConnectionId: 'c-zapi', intervalSeconds: 300 });
        await expect(service.create('u1', whatsapp)).rejects.toThrow(/360 segundos/);
        expect(await service.create('u1', { ...whatsapp, intervalSeconds: 360 })).toBeDefined();
      });

      it('cada tentativa abaixo do piso é uma violação; no limiar o usuário é bloqueado (429) e auditado', async () => {
        for (let i = 0; i < 5; i += 1) {
          await expect(service.create('u1', input({ intervalSeconds: 60 }))).rejects.toMatchObject({
            status: 400,
          });
        }
        await expect(service.create('u1', input())).rejects.toMatchObject({ status: 429 });
        expect(audit.actions()).toContain('MONITOR_LOCKED_OUT');
        expect(monitors.monitors.size).toBe(0);
      });
    });

    describe('fontes', () => {
      it('exige ao menos uma fonte', async () => {
        await expect(service.create('u1', input({ sources: [] }))).rejects.toMatchObject({
          status: 400,
        });
      });

      it('grupo de WhatsApp exige o termo de risco do WhatsApp', async () => {
        consent.accepted = false;
        const sources = [{ kind: 'WHATSAPP_GROUP' as const, groupId: '120363111111111111-group' }];
        await expect(service.create('u1', input({ sources }))).rejects.toMatchObject({
          status: 403,
        });
        consent.accepted = true;
        expect(await service.create('u1', input({ sources }))).toBeDefined();
      });

      it('id de grupo inválido: 400', async () => {
        const sources = [{ kind: 'WHATSAPP_GROUP' as const, groupId: '../etc' }];
        await expect(service.create('u1', input({ sources }))).rejects.toMatchObject({
          status: 400,
        });
      });

      it('origem igual ao destino (laço): 400', async () => {
        const sources = [{ kind: 'WHATSAPP_GROUP' as const, groupId: '120363000000000001-group' }];
        await expect(
          service.create(
            'u1',
            input({ destinationConnectionId: 'c-zapi', intervalSeconds: 600, sources }),
          ),
        ).rejects.toThrow(/origem não pode ser o grupo de destino/);
      });

      it('grupos demais num monitor (teto 3): 403', async () => {
        const sources = ['1', '2', '3', '4'].map((n) => ({
          kind: 'WHATSAPP_GROUP' as const,
          groupId: `12036311111111111${n}-group`,
        }));
        await expect(service.create('u1', input({ sources }))).rejects.toMatchObject({
          status: 403,
        });
      });

      it('página em IP interno ou metadados da nuvem: 400, nada é criado', async () => {
        jest.spyOn(egressDns, 'lookup').mockResolvedValue([{ address: '169.254.169.254' }]);
        await expect(service.create('u1', input())).rejects.toMatchObject({ status: 400 });
        expect(monitors.monitors.size).toBe(0);
      });

      it('página em http (sem TLS): 400', async () => {
        const sources = [{ kind: 'PAGE_SCAN' as const, url: 'http://blog.exemplo.com/ofertas' }];
        await expect(service.create('u1', input({ sources }))).rejects.toMatchObject({
          status: 400,
        });
      });

      it('normaliza as fontes: grupo sem url, página sem groupId', async () => {
        const created = await service.create(
          'u1',
          input({
            sources: [
              {
                kind: 'WHATSAPP_GROUP',
                groupId: '120363111111111111-group',
                url: 'https://lixo.com',
              },
              { kind: 'PAGE_SCAN', url: 'https://blog.exemplo.com/ofertas', groupId: 'lixo-aqui' },
            ],
          }),
        );
        expect(created.sources).toMatchObject([
          { kind: 'WHATSAPP_GROUP', groupId: '120363111111111111-group', url: null },
          { kind: 'PAGE_SCAN', groupId: null, url: 'https://blog.exemplo.com/ofertas' },
        ]);
      });
    });
  });

  describe('ownership', () => {
    it('monitor de outro usuário: 404 em get, pause, resume, remove e dashboard', async () => {
      const mine = await service.create('u1', input());
      for (const call of [
        () => service.get('u2', mine.id),
        () => service.pause('u2', mine.id),
        () => service.resume('u2', mine.id),
        () => service.remove('u2', mine.id),
        () => service.dashboard('u2', mine.id),
      ]) {
        await expect(call()).rejects.toMatchObject({ status: 404 });
      }
      expect(monitors.monitors.get(mine.id)?.status).toBe('ACTIVE');
    });

    it('list devolve só os do usuário', async () => {
      await service.create('u1', input());
      expect(await service.list('u2')).toEqual([]);
      expect(await service.list('u1')).toHaveLength(1);
    });
  });

  describe('pausar, retomar, apagar', () => {
    it('pause e resume mudam o estado e auditam; retomar tira do disjuntor e zera as falhas', async () => {
      const m = await service.create('u1', input());
      await service.pause('u1', m.id);
      expect(m.status).toBe('PAUSED');
      m.status = 'PAUSED_BY_GUARD';
      m.consecutiveFailures = 3;
      await service.resume('u1', m.id);
      expect(m).toMatchObject({ status: 'ACTIVE', consecutiveFailures: 0 });
      expect(audit.actions()).toEqual([
        'MONITOR_CREATED',
        'MONITOR_RISK_ACCEPTED',
        'MONITOR_PAUSED',
        'MONITOR_RESUMED',
      ]);
    });

    it('usuário bloqueado por abuso não consegue retomar', async () => {
      const m = await service.create('u1', input());
      await service.pause('u1', m.id);
      for (let i = 0; i < 5; i += 1) {
        await service.create('u1', input({ intervalSeconds: 60 })).catch(() => undefined);
      }
      await expect(service.resume('u1', m.id)).rejects.toMatchObject({ status: 429 });
    });

    it('remove apaga e audita', async () => {
      const m = await service.create('u1', input());
      await service.remove('u1', m.id);
      expect(monitors.monitors.size).toBe(0);
      expect(audit.actions()).toContain('MONITOR_DELETED');
    });
  });

  describe('dashboard', () => {
    it('devolve contagens, ofertas recentes e o motivo de espera atual', async () => {
      const m = await service.create('u1', input({ windowStartHour: 14, windowEndHour: 20 }));
      await offers.enqueue(m.id, {
        dedupeHash: 'h',
        url: 'https://loja.com/p/1',
        expiresAt: new Date(NOON.getTime() + 1),
      });
      const view = await service.dashboard('u1', m.id, NOON);
      expect(view.last24h).toEqual({ QUEUED: 1 });
      expect(view.recentOffers).toHaveLength(1);
      expect(view.currentHold).toBe('OUTSIDE_WINDOW');
    });
  });
});
