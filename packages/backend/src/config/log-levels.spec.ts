import { resolveLogLevels } from './log-levels';

describe('resolveLogLevels', () => {
  it.each([
    ['error', ['fatal', 'error']],
    ['warn', ['fatal', 'error', 'warn']],
    ['info', ['fatal', 'error', 'warn', 'log']],
    ['debug', ['fatal', 'error', 'warn', 'log', 'debug']],
    ['verbose', ['fatal', 'error', 'warn', 'log', 'debug', 'verbose']],
  ] as const)('%s', (level, expected) => {
    expect(resolveLogLevels(level)).toEqual(expected);
  });

  it('valor ausente ou desconhecido cai em info', () => {
    expect(resolveLogLevels(undefined)).toEqual(['fatal', 'error', 'warn', 'log']);
    expect(resolveLogLevels('loud')).toEqual(['fatal', 'error', 'warn', 'log']);
  });
});
