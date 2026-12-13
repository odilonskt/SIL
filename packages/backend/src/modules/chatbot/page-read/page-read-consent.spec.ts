import {
  AuditLogPageReadConsent,
  PAGE_READ_OPT_IN_ACTION,
  PAGE_READ_OPT_OUT_ACTION,
} from './page-read-consent';
import { PAGE_READ_TERM_VERSION } from './page-read-hosts';

type Row = { userId?: string; action: string; entityId: string | null; createdAt: Date };
type Clause = { action: string; entityId?: string };

describe('AuditLogPageReadConsent (opt-in da leitura de página, sem migração)', () => {
  const T0 = new Date('2026-12-01T10:00:00.000Z');
  const T1 = new Date('2026-12-01T10:00:01.000Z');
  const inRow = (createdAt: Date, entityId: string | null = PAGE_READ_TERM_VERSION): Row => ({
    action: PAGE_READ_OPT_IN_ACTION,
    entityId,
    createdAt,
  });
  const outRow = (createdAt: Date): Row => ({
    action: PAGE_READ_OPT_OUT_ACTION,
    entityId: null,
    createdAt,
  });

  /** Banco falso que aplica `where.userId`, `where.OR`, `orderBy createdAt desc` e `take` (a ordem dos empates é a da lista). */
  const build = (rows: Row[]) => {
    const findMany = jest.fn(
      async (args: { where: { userId: string; OR: Clause[] }; take: number }) =>
        rows
          .filter(
            (r) =>
              (r.userId ?? 'u1') === args.where.userId &&
              args.where.OR.some(
                (c) =>
                  c.action === r.action && (c.entityId === undefined || c.entityId === r.entityId),
              ),
          )
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
          .slice(0, args.take),
    );
    const create = jest.fn(async () => ({}));
    const consent = new AuditLogPageReadConsent({ auditLog: { findMany, create } } as never);
    return { consent, findMany, create };
  };

  it('sem registro: não aceitou (falha fechada)', async () => {
    expect(await build([]).consent.hasAccepted('u1')).toBe(false);
  });

  it('último registro é o aceite: aceitou; é a revogação: não aceitou', async () => {
    expect(await build([outRow(T0), inRow(T1)]).consent.hasAccepted('u1')).toBe(true);
    expect(await build([inRow(T0), outRow(T1)]).consent.hasAccepted('u1')).toBe(false);
  });

  it('consulta só as linhas do próprio usuário, a mais recente primeiro', async () => {
    const { consent, findMany } = build([]);
    await consent.hasAccepted('u1');
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ userId: 'u1' }),
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(await build([inRow(T0)]).consent.hasAccepted('outro')).toBe(false);
  });

  it('aceite de versão antiga do termo não vale para o termo atual', async () => {
    expect(await build([inRow(T0, 'v-antiga')]).consent.hasAccepted('u1')).toBe(false);
    expect(await build([inRow(T0, null)]).consent.hasAccepted('u1')).toBe(false);
    expect(await build([inRow(T0, PAGE_READ_TERM_VERSION)]).consent.hasAccepted('u1')).toBe(true);
  });

  it('aceite e revogação no mesmo instante (duplo clique): revogado, em qualquer ordem de retorno', async () => {
    expect(await build([inRow(T0), outRow(T0)]).consent.hasAccepted('u1')).toBe(false);
    expect(await build([outRow(T0), inRow(T0)]).consent.hasAccepted('u1')).toBe(false);
  });

  it('revogação mais antiga que o aceite não atrapalha', async () => {
    expect(await build([outRow(T0), inRow(T1)]).consent.hasAccepted('u1')).toBe(true);
  });

  it('aceitar registra usuário e versão do termo; revogar registra a saída', async () => {
    const { consent, create } = build([]);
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
