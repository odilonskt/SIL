import { PriceSighting, verifiedReferencePrice } from './verified-discount';

const NOW = new Date('2026-12-31T12:00:00Z');
const RULES = { windowDays: 30, minHistoryDays: 7, minMarginPercent: 5 };
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);
const seen = (price: number, from: number, to: number): PriceSighting => ({
  price,
  capturedAt: daysAgo(from),
  lastSeenAt: daysAgo(to),
});
const verify = (history: PriceSighting[], price: number, originalPrice?: number) =>
  verifiedReferencePrice(history, price, originalPrice, NOW, RULES);

describe('verifiedReferencePrice', () => {
  it('preço estável não vira desconto, por maior que seja o "de" da loja', () => {
    expect(verify([seen(100, 25, 0)], 100, 300)).toBeNull();
  });

  it('queda real devolve a mediana do histórico, não o "de" inflado', () => {
    expect(verify([seen(100, 20, 1)], 80, 300)).toBe(100);
  });

  it('nunca passa do preço anterior informado pela loja', () => {
    expect(verify([seen(100, 20, 1)], 80, 90)).toBe(90);
  });

  it('sem "de" da loja, ou "de" que não é maior, não há selo', () => {
    expect(verify([seen(100, 20, 1)], 80)).toBeNull();
    expect(verify([seen(100, 20, 1)], 80, 80)).toBeNull();
  });

  it('uma única consulta antiga não prova nada, e pouco tempo observado também não', () => {
    expect(verify([seen(100, 25, 25)], 80, 100)).toBeNull();
    expect(verify([seen(100, 5, 0)], 80, 100)).toBeNull();
    expect(verify([], 80, 100)).toBeNull();
  });

  it('o que ficou fora da janela não conta', () => {
    expect(verify([seen(100, 90, 40)], 80, 100)).toBeNull();
  });

  it('a mediana pesa o tempo: um pico curto antes da "promoção" não engana', () => {
    expect(verify([seen(80, 30, 3), seen(120, 3, 1)], 80, 120)).toBeNull();
  });

  it('queda menor que a margem não vira selo', () => {
    expect(verify([seen(100, 20, 1)], 96, 100)).toBeNull();
    expect(verify([seen(100, 20, 1)], 95, 100)).toBe(100);
  });
});
