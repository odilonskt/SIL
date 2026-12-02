import { SocialPlatform } from '../../../generated/prisma/client';
import {
  CHANNEL_CHAR_LIMITS,
  getChannelCharLimit,
  TELEGRAM_PHOTO_CAPTION_LIMIT,
} from './channel-char-limits';

describe('CHANNEL_CHAR_LIMITS', () => {
  it('tem um limite positivo pra todo valor de SocialPlatform (nenhum canal esquecido)', () => {
    const platforms = Object.values(SocialPlatform);
    for (const platform of platforms) {
      expect(CHANNEL_CHAR_LIMITS[platform]).toBeGreaterThan(0);
    }
  });

  it('WhatsApp em envio assistido usa o limite do WhatsApp (4096, #176)', () => {
    expect(CHANNEL_CHAR_LIMITS.WHATSAPP_ASSISTED).toBe(4096);
    expect(CHANNEL_CHAR_LIMITS.WHATSAPP_ASSISTED).toBe(CHANNEL_CHAR_LIMITS.WHATSAPP);
  });

  it('getChannelCharLimit devolve o valor da tabela', () => {
    expect(getChannelCharLimit('X')).toBe(280);
    expect(getChannelCharLimit('TELEGRAM')).toBe(4096);
  });
});

describe('getChannelCharLimit com imagem', () => {
  it('Telegram com foto: a legenda vai até 1024 (sendPhoto), não os 4096 do sendMessage', () => {
    expect(TELEGRAM_PHOTO_CAPTION_LIMIT).toBe(1024);
    expect(getChannelCharLimit('TELEGRAM', { hasImage: true })).toBe(1024);
    expect(getChannelCharLimit('TELEGRAM', { hasImage: false })).toBe(4096);
    expect(getChannelCharLimit('TELEGRAM')).toBe(4096);
  });

  it('WhatsApp por QR Code com imagem: a legenda vai até 1024, não os 4096 do texto', () => {
    expect(getChannelCharLimit('WHATSAPP_ZAPI', { hasImage: true })).toBe(1024);
    expect(getChannelCharLimit('WHATSAPP_ZAPI', { hasImage: false })).toBe(4096);
  });

  it('os outros canais não mudam por causa da imagem', () => {
    const withCaptionLimit = ['TELEGRAM', 'WHATSAPP_ZAPI'];
    for (const platform of Object.values(SocialPlatform).filter(
      (p) => !withCaptionLimit.includes(p),
    )) {
      expect(getChannelCharLimit(platform, { hasImage: true })).toBe(CHANNEL_CHAR_LIMITS[platform]);
    }
  });

  it('com imagem o limite nunca passa do limite sem imagem', () => {
    for (const platform of Object.values(SocialPlatform)) {
      expect(getChannelCharLimit(platform, { hasImage: true })).toBeLessThanOrEqual(
        getChannelCharLimit(platform),
      );
    }
  });
});
