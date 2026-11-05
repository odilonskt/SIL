import { SocialPlatform } from '../../../generated/prisma/client';
import { CHANNEL_CHAR_LIMITS, getChannelCharLimit } from './channel-char-limits';

describe('CHANNEL_CHAR_LIMITS', () => {
  it('tem um limite positivo pra todo valor de SocialPlatform (nenhum canal esquecido)', () => {
    const platforms = Object.values(SocialPlatform);
    for (const platform of platforms) {
      expect(CHANNEL_CHAR_LIMITS[platform]).toBeGreaterThan(0);
    }
  });

  it('getChannelCharLimit devolve o valor da tabela', () => {
    expect(getChannelCharLimit('X')).toBe(280);
    expect(getChannelCharLimit('TELEGRAM')).toBe(4096);
  });
});
