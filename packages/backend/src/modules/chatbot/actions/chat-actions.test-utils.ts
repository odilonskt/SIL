import { DEFAULT_SEND_POLICY } from '../../zapi/domain/send-policy';

export const USER = '11111111-1111-4111-8111-111111111111';
export const OTHER = '22222222-2222-4222-8222-222222222222';
export const POST = '44444444-4444-4444-8444-444444444444';
export const ACTION = '55555555-5555-4555-8555-555555555555';

export const policyProvider = { get: () => DEFAULT_SEND_POLICY };

type Row = Record<string, unknown> & { id: string; userId: string };
type Where = Record<string, unknown>;

/** Compara só os operadores que o serviço usa (igualdade, gt, gte, lt, lte, in). */
function matches(row: Row, where: Where): boolean {
  return Object.entries(where).every(([key, cond]) => {
    const value = row[key];
    if (cond && typeof cond === 'object' && !(cond instanceof Date)) {
      const c = cond as Record<string, unknown>;
      // Filtro de caminho em coluna Json (`{ path: ['attempt'], equals: token }`).
      if ('path' in c) {
        const nested = (c.path as string[]).reduce<unknown>(
          (acc, k) => (acc && typeof acc === 'object' ? (acc as Row)[k] : undefined),
          value,
        );
        return nested === c.equals;
      }
      const cmp = (x: unknown) => (x instanceof Date ? x.getTime() : (x as number));
      if ('in' in c) return (c.in as unknown[]).includes(value);
      if ('gt' in c && !(cmp(value) > cmp(c.gt))) return false;
      if ('gte' in c && !(cmp(value) >= cmp(c.gte))) return false;
      if ('lt' in c && !(cmp(value) < cmp(c.lt))) return false;
      if ('lte' in c && !(cmp(value) <= cmp(c.lte))) return false;
      return true;
    }
    return value === cond;
  });
}

/** `chatPendingAction` em memória com o CAS do `updateMany` (uma linha por vez, sem await no meio da comparação). */
export function fakeActionTable(initial: Row[] = []) {
  const rows = initial;
  return {
    rows,
    delegate: {
      findFirst: jest.fn(({ where }: { where: Where }) =>
        Promise.resolve(rows.find((r) => matches(r, where)) ?? null),
      ),
      count: jest.fn(({ where }: { where: Where }) =>
        Promise.resolve(rows.filter((r) => matches(r, where)).length),
      ),
      create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: ACTION,
          status: 'PENDING',
          confirmedAt: null,
          undoneAt: null,
          result: null,
          errorCode: null,
          updatedAt: new Date(),
          ...data,
        } as unknown as Row;
        rows.push(row);
        return Promise.resolve({ id: row.id });
      }),
      updateMany: jest.fn(({ where, data }: { where: Where; data: Record<string, unknown> }) => {
        const hit = rows.filter((r) => matches(r, where));
        for (const row of hit) Object.assign(row, data, { updatedAt: new Date() });
        return Promise.resolve({ count: hit.length });
      }),
    },
  };
}
