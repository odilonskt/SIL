import { looserOverrides, tiersUpTo, visibleBotsWhere } from './bot-template-policy';

describe('bot-template-policy', () => {
  it('tiersUpTo inclui o próprio tier e os abaixo', () => {
    expect(tiersUpTo('FREE')).toEqual(['FREE']);
    expect(tiersUpTo('STARTER')).toEqual(['FREE', 'STARTER']);
    expect(tiersUpTo('ENTERPRISE')).toHaveLength(5);
  });

  it('plano por grupos vê os bots do Profissional e os do próprio nível', () => {
    expect(tiersUpTo('GRUPOS_PRO')).toEqual([
      'FREE',
      'STARTER',
      'PRO',
      'GRUPOS_START',
      'GRUPOS_PLUS',
      'GRUPOS_PRO',
    ]);
  });

  it('STARTER não alcança bot PRO', () => {
    expect(tiersUpTo('STARTER')).not.toContain('PRO');
  });

  it('visibilidade: ativo, catálogo ou do próprio usuário, tier dentro do plano', () => {
    expect(visibleBotsWhere('u1', 'PRO')).toEqual({
      isActive: true,
      OR: [{ ownerUserId: null }, { ownerUserId: 'u1' }],
      minTier: { in: ['FREE', 'STARTER', 'PRO'] },
    });
  });

  it('sem assinatura válida não vê nenhum tier', () => {
    expect(visibleBotsWhere('u1', null).minTier).toEqual({ in: [] });
  });

  describe('looserOverrides', () => {
    const bot = {
      intervalMinutes: 60,
      minPrice: 10,
      maxPrice: 500,
      minDiscountPercent: 20,
      minRating: null,
    };

    it('intervalo menor que o do modelo é frouxo', () => {
      expect(looserOverrides(bot, { intervalMinutes: 30 })).toEqual(['intervalMinutes']);
    });

    it('valores que apertam passam', () => {
      expect(
        looserOverrides(bot, {
          intervalMinutes: 120,
          minPrice: 20,
          maxPrice: 300,
          minDiscountPercent: 30,
          minRating: 4,
        }),
      ).toEqual([]);
    });

    it('maxPrice acima e pisos abaixo são frouxos', () => {
      expect(looserOverrides(bot, { maxPrice: 900, minPrice: 5, minDiscountPercent: 10 })).toEqual([
        'minPrice',
        'minDiscountPercent',
        'maxPrice',
      ]);
    });

    it('modelo sem maxPrice: qualquer teto do cliente aperta', () => {
      expect(looserOverrides({ ...bot, maxPrice: null }, { maxPrice: 9999 })).toEqual([]);
    });
  });
});
