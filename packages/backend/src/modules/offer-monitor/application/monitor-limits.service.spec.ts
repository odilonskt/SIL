import {
  FakeAbuseLedger,
  FakeAudit,
  FakeMonitorRepo,
  FakePlans,
  FakePolicy,
} from '../testing/in-memory';
import { AbuseGuardService } from './abuse-guard.service';
import { MonitorLimitsService } from './monitor-limits.service';

describe('MonitorLimitsService', () => {
  const build = (policy = new FakePolicy(), abuse = new FakeAbuseLedger()) => {
    const plans = new FakePlans();
    const monitors = new FakeMonitorRepo();
    const guard = new AbuseGuardService(abuse, policy, new FakeAudit());
    return { service: new MonitorLimitsService(policy, plans, monitors, guard), plans };
  };

  it('o piso do WhatsApp vem da cadência de envio: max(90+60, 3600/10) = 360', async () => {
    const { service } = build();
    expect((await service.getLimits('u1')).intervalFloorSeconds).toEqual({
      whatsapp: 360,
      other: 300,
    });
  });

  it('o piso acompanha a cadência (6 envios/h => 600 s)', async () => {
    const { service } = build(new FakePolicy({}, {}, { hourlyCapPerChannel: 6 }));
    expect((await service.getLimits('u1')).intervalFloorSeconds.whatsapp).toBe(600);
  });

  it('mostra o plano, o uso, o silêncio noturno e o bloqueio', async () => {
    const ledger = new FakeAbuseLedger();
    const { service, plans } = build(new FakePolicy(), ledger);
    plans.limits = { maxMonitors: 2, maxSources: 4 };
    ledger.locked.add('u1');
    expect(await service.getLimits('u1')).toMatchObject({
      plan: { maxMonitors: 2, maxSourcesPerMonitor: 4, monitorsUsed: 0 },
      quietHours: { startHour: 22, endHour: 7, timeZone: 'America/Sao_Paulo' },
      lockedOut: true,
    });
  });
});
