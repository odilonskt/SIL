import {
  assertValidSalesPostTransition,
  InvalidSalesPostTransitionError,
  aggregatePostStatus,
} from './sales-post-transitions';

describe('assertValidSalesPostTransition', () => {
  it.each([
    ['DRAFT', 'SCHEDULED'],
    ['DRAFT', 'CANCELED'],
    ['SCHEDULED', 'SENT'],
    ['SCHEDULED', 'FAILED'],
    // Desfazer agendamento (chat, BR-PUB-001).
    ['SCHEDULED', 'CANCELED'],
    // Envio assistido (#176): o disparo deixa o post aguardando e a confirmação do dono fecha.
    ['SCHEDULED', 'ASSISTED'],
    ['ASSISTED', 'SENT'],
    ['ASSISTED', 'FAILED'],
    ['ASSISTED', 'ASSISTED'],
    ['FAILED', 'SENT'],
    ['FAILED', 'FAILED'],
    ['SENT', 'SENT'],
    ['CANCELED', 'CANCELED'],
  ] as const)('permite %s -> %s', (from, to) => {
    expect(() => assertValidSalesPostTransition(from, to)).not.toThrow();
  });

  it.each([
    ['DRAFT', 'SENT'],
    ['DRAFT', 'FAILED'],
    ['SENT', 'DRAFT'],
    ['SENT', 'SCHEDULED'],
    ['SENT', 'FAILED'],
    ['CANCELED', 'SCHEDULED'],
    ['CANCELED', 'DRAFT'],
    ['FAILED', 'DRAFT'],
    ['FAILED', 'CANCELED'],
    ['SCHEDULED', 'DRAFT'],
    ['ASSISTED', 'DRAFT'],
    ['ASSISTED', 'SCHEDULED'],
    ['ASSISTED', 'CANCELED'],
    ['SENT', 'ASSISTED'],
    ['FAILED', 'ASSISTED'],
    ['DRAFT', 'ASSISTED'],
    ['CANCELED', 'ASSISTED'],
  ] as const)('rejeita %s -> %s', (from, to) => {
    expect(() => assertValidSalesPostTransition(from, to)).toThrow(InvalidSalesPostTransitionError);
  });
});

describe('aggregatePostStatus (#478)', () => {
  it.each([
    [['SENT', 'SENT'], 'SENT'],
    [['SENT', 'FAILED'], 'FAILED'],
    [['SENT', 'SCHEDULED'], null],
    [['SENT', 'ASSISTED'], 'ASSISTED'],
    [[], 'FAILED'],
    [['CANCELED'], 'FAILED'],
    // Canal que a campanha pulou (CANCELED) não conta contra os que enviaram.
    [['SENT', 'CANCELED', 'SENT'], 'SENT'],
    [['SCHEDULED', 'CANCELED'], null],
  ] as const)('%j -> %s', (statuses, expected) => {
    expect(aggregatePostStatus([...statuses])).toBe(expected);
  });
});
