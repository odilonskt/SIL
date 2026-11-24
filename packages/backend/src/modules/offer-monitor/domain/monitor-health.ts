/**
 * Disjuntor do monitor: falhas de envio SEGUIDAS pausam o monitor. Sinal de banimento (instância caiu, número
 * bloqueado, 4xx) não é insistido: só o usuário retoma. Regra pura; quem persiste é a aplicação.
 */
export interface BreakerState {
  consecutiveFailures: number;
}

export interface BreakerResult extends BreakerState {
  /** `true` quando o monitor deve ir para `PAUSED_BY_GUARD`. */
  trip: boolean;
}

export function applyOutcome(
  state: BreakerState,
  outcome: 'SUCCESS' | 'FAILURE',
  threshold: number,
): BreakerResult {
  if (outcome === 'SUCCESS') {
    return { consecutiveFailures: 0, trip: false };
  }
  const consecutiveFailures = state.consecutiveFailures + 1;
  return { consecutiveFailures, trip: consecutiveFailures >= threshold };
}
