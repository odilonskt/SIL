import {
  assertValidSalesPostTransition,
  InvalidSalesPostTransitionError,
} from './sales-post-transitions';

describe('assertValidSalesPostTransition', () => {
  it.each([
    ['DRAFT', 'SCHEDULED'],
    ['DRAFT', 'CANCELED'],
    ['SCHEDULED', 'SENT'],
    ['SCHEDULED', 'FAILED'],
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
