import { FakeAbuseLedger, FakeAudit, FakePolicy } from '../testing/in-memory';
import { AbuseGuardService } from './abuse-guard.service';

describe('AbuseGuardService (bloqueio temporário por abuso dos limites)', () => {
  let ledger: FakeAbuseLedger;
  let audit: FakeAudit;
  let guard: AbuseGuardService;

  beforeEach(() => {
    ledger = new FakeAbuseLedger();
    audit = new FakeAudit();
    guard = new AbuseGuardService(ledger, new FakePolicy({ abuseStrikes: 3 }), audit);
  });

  it('abaixo do limiar não bloqueia', async () => {
    await guard.recordViolation('u1');
    await guard.recordViolation('u1');
    await expect(guard.assertNotLockedOut('u1')).resolves.toBeUndefined();
    expect(audit.actions()).toEqual([]);
  });

  it('no limiar bloqueia, audita UMA vez e responde 429 com o prazo', async () => {
    for (let i = 0; i < 3; i += 1) {
      await guard.recordViolation('u1');
    }
    await expect(guard.assertNotLockedOut('u1')).rejects.toMatchObject({ status: 429 });
    await expect(guard.assertNotLockedOut('u1')).rejects.toThrow(/60 minutos/);
    expect(audit.actions()).toEqual(['MONITOR_LOCKED_OUT']);
  });

  it('violações além do limiar não auditam de novo nem estendem o bloqueio', async () => {
    for (let i = 0; i < 6; i += 1) {
      await guard.recordViolation('u1');
    }
    expect(audit.actions()).toEqual(['MONITOR_LOCKED_OUT']);
  });

  it('o bloqueio é por usuário: outro usuário segue livre', async () => {
    for (let i = 0; i < 3; i += 1) {
      await guard.recordViolation('u1');
    }
    await expect(guard.assertNotLockedOut('u2')).resolves.toBeUndefined();
    expect(await guard.isLockedOut('u2')).toBe(false);
  });
});
