import { applyOutcome } from './monitor-health';

describe('applyOutcome (disjuntor)', () => {
  it('falhas seguidas contam e só o limiar abre o disjuntor', () => {
    const first = applyOutcome({ consecutiveFailures: 0 }, 'FAILURE', 3);
    expect(first).toEqual({ consecutiveFailures: 1, trip: false });

    const second = applyOutcome(first, 'FAILURE', 3);
    expect(second).toEqual({ consecutiveFailures: 2, trip: false });

    const third = applyOutcome(second, 'FAILURE', 3);
    expect(third).toEqual({ consecutiveFailures: 3, trip: true });
  });

  it('um sucesso zera a sequência', () => {
    expect(applyOutcome({ consecutiveFailures: 2 }, 'SUCCESS', 3)).toEqual({
      consecutiveFailures: 0,
      trip: false,
    });
  });

  it('depois de abrir continua abrindo enquanto falhar (quem pausa é o chamador)', () => {
    expect(applyOutcome({ consecutiveFailures: 3 }, 'FAILURE', 3).trip).toBe(true);
  });
});
