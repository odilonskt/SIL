import { brazilHour } from './clock';

describe('brazilHour', () => {
  it('converte UTC para a hora de Brasília (UTC-3)', () => {
    expect(brazilHour(new Date('2026-11-18T15:00:00Z'))).toBe(12);
    expect(brazilHour(new Date('2026-11-18T02:59:00Z'))).toBe(23);
  });

  it('a virada do dia usa o dia do Brasil, não o do servidor', () => {
    expect(brazilHour(new Date('2026-11-18T03:00:00Z'))).toBe(0);
  });
});
