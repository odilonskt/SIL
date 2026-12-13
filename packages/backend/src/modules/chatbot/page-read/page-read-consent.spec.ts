import {
  AuditLogPageReadConsent,
  PAGE_READ_OPT_IN_ACTION,
  PAGE_READ_OPT_OUT_ACTION,
} from './page-read-consent';
import { PAGE_READ_TERM_VERSION } from './page-read-hosts';

describe('AuditLogPageReadConsent (opt-in da leitura de página, sem migração)', () => {
  const build = (last: { action: string } | null) => {
    const findFirst = jest.fn(async () => last);
    const create = jest.fn(async () => ({}));
    const consent = new AuditLogPageReadConsent({ auditLog: { findFirst, create } } as never);
    return { consent, findFirst, create };
  };

  it('sem registro: não aceitou (falha fechada)', async () => {
    expect(await build(null).consent.hasAccepted('u1')).toBe(false);
  });

  it('último registro é o aceite: aceitou; é a revogação: não aceitou', async () => {
    expect(await build({ action: PAGE_READ_OPT_IN_ACTION }).consent.hasAccepted('u1')).toBe(true);
    expect(await build({ action: PAGE_READ_OPT_OUT_ACTION }).consent.hasAccepted('u1')).toBe(false);
  });

  it('consulta só as linhas do próprio usuário, a mais recente', async () => {
    const { consent, findFirst } = build(null);
    await consent.hasAccepted('u1');
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'u1' }),
        orderBy: { createdAt: 'desc' },
      }),
    );
  });

  it('aceitar registra usuário e versão do termo; revogar registra a saída', async () => {
    const { consent, create } = build(null);
    await consent.accept('u1');
    await consent.revoke('u1');
    expect(create).toHaveBeenNthCalledWith(1, {
      data: {
        userId: 'u1',
        action: PAGE_READ_OPT_IN_ACTION,
        entity: 'ChatbotPageRead',
        entityId: PAGE_READ_TERM_VERSION,
      },
    });
    expect(create).toHaveBeenNthCalledWith(2, {
      data: {
        userId: 'u1',
        action: PAGE_READ_OPT_OUT_ACTION,
        entity: 'ChatbotPageRead',
        entityId: null,
      },
    });
  });
});
