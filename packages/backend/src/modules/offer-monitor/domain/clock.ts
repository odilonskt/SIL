/**
 * Relógio do domínio: o "dia" e a "hora" do usuário são os do Brasil, não os do servidor. Puro (sem relógio global:
 * recebe o `Date`). Cópia mínima de propósito do que o módulo `zapi` faz: assim o monitor não importa código de outro
 * contexto e pode ser extraído como serviço (docs/MIGRACAO_MONITOR.md, "Extração para microsserviço").
 */
const TIME_ZONE = 'America/Sao_Paulo';

/** Hora (0-23) no fuso de Brasília. */
export function brazilHour(now: Date): number {
  const part = new Intl.DateTimeFormat('en-CA', {
    timeZone: TIME_ZONE,
    hour: '2-digit',
    hourCycle: 'h23',
  })
    .formatToParts(now)
    .find((p) => p.type === 'hour');
  return Number(part?.value ?? '0');
}
