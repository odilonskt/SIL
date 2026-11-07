import type { LogLevel } from '@nestjs/common';

// Ordem crescente de verbosidade; cada nivel inclui os anteriores.
// `info` corresponde ao `log` do Nest.
const ORDER: Array<{ name: string; nest: LogLevel }> = [
  { name: 'error', nest: 'error' },
  { name: 'warn', nest: 'warn' },
  { name: 'info', nest: 'log' },
  { name: 'debug', nest: 'debug' },
  { name: 'verbose', nest: 'verbose' },
];

export function resolveLogLevels(level: string | undefined): LogLevel[] {
  const found = ORDER.findIndex((l) => l.name === level);
  const last = found === -1 ? ORDER.findIndex((l) => l.name === 'info') : found;
  return ['fatal', ...ORDER.slice(0, last + 1).map((l) => l.nest)];
}
