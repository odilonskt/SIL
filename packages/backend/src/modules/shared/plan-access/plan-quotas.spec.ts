import { PlanTier } from '../../../../generated/prisma/client';
import { CHAT_CANVAS_QUOTAS } from '../../../../prisma/plan-quotas';

describe('CHAT_CANVAS_QUOTAS (seed): nulo = ilimitado, então chat e IA do canvas nunca podem ser nulos', () => {
  it.each(Object.values(PlanTier))('%s tem chat e sugestões de IA do canvas definidos', (tier) => {
    const [chat, canvasAi, designs] = CHAT_CANVAS_QUOTAS[tier];
    expect(typeof chat).toBe('number');
    expect(typeof canvasAi).toBe('number');
    if (designs === null) {
      expect(['ENTERPRISE', 'GRUPOS_MASTER']).toContain(tier);
    }
  });
});
