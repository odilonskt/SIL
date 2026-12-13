import { TelegramReplyError } from './telegram-api.client';
import { ForbiddenException, HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RedisService } from '../shared/redis/redis.service';
import {
  TELEGRAM_UPDATE_DEDUPE_TTL_SECONDS,
  TELEGRAM_WEBHOOK_INVALID_WINDOW_SECONDS,
  TELEGRAM_WEBHOOK_MAX_INVALID_ATTEMPTS,
  TelegramBotController,
} from './telegram-bot.controller';
import { TelegramBotService } from './telegram-bot.service';
import { TelegramUpdate } from './interfaces/telegram-update.interface';

const SECRET = 's'.repeat(32);
const IP = '203.0.113.9';
const update = { update_id: 1 } as TelegramUpdate;

// Redis em memória: os contadores por IP e a reserva de update_id (claimOnce/release) que o controller usa.
function buildRedis() {
  const store = new Map<string, number>();
  const claimed = new Set<string>();
  return {
    store,
    getCounter: jest.fn(async (key: string) => store.get(key) ?? 0),
    incrementCounter: jest.fn(async (key: string, _ttl: number) => {
      const next = (store.get(key) ?? 0) + 1;
      store.set(key, next);
      return next;
    }),
    claimOnce: jest.fn(async (key: string, _ttl: number) => {
      if (claimed.has(key)) return false;
      claimed.add(key);
      return true;
    }),
    release: jest.fn(async (key: string) => {
      claimed.delete(key);
    }),
  };
}

function build() {
  const redis = buildRedis();
  const service = { handleUpdate: jest.fn().mockResolvedValue(undefined) };
  const config = { get: jest.fn().mockReturnValue(SECRET) };
  const controller = new TelegramBotController(
    service as unknown as TelegramBotService,
    config as unknown as ConfigService,
    redis as unknown as RedisService,
  );
  return { controller, redis, service };
}

describe('TelegramBotController.webhook (#80)', () => {
  it('update legítimo com o segredo correto é processado e não conta falha', async () => {
    const { controller, redis, service } = build();

    await expect(controller.webhook(update, SECRET, IP)).resolves.toEqual({ ok: true });

    expect(service.handleUpdate).toHaveBeenCalledWith(update);
    expect(redis.incrementCounter).not.toHaveBeenCalled();
  });

  it.each([[undefined], ['errado']])('segredo %j -> 403 e conta a falha por IP', async (token) => {
    const { controller, redis, service } = build();

    await expect(controller.webhook(update, token, IP)).rejects.toBeInstanceOf(ForbiddenException);

    expect(redis.incrementCounter).toHaveBeenCalledWith(
      `telegram-webhook:invalid:${IP}`,
      TELEGRAM_WEBHOOK_INVALID_WINDOW_SECONDS,
    );
    expect(service.handleUpdate).not.toHaveBeenCalled();
  });

  it('depois de 10 falhas seguidas do mesmo IP passa a responder 429', async () => {
    const { controller } = build();

    for (let i = 0; i < TELEGRAM_WEBHOOK_MAX_INVALID_ATTEMPTS; i++) {
      await expect(controller.webhook(update, 'errado', IP)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    }

    const blocked = await controller.webhook(update, 'errado', IP).catch((e: HttpException) => e);
    expect(blocked).toBeInstanceOf(HttpException);
    expect((blocked as HttpException).getStatus()).toBe(429);
  });

  it('IP com contador estourado ainda tem o update com segredo correto processado (ninguém derruba o bot)', async () => {
    const { controller, redis, service } = build();
    redis.store.set(`telegram-webhook:invalid:${IP}`, TELEGRAM_WEBHOOK_MAX_INVALID_ATTEMPTS);

    await expect(controller.webhook(update, SECRET, IP)).resolves.toEqual({ ok: true });

    expect(service.handleUpdate).toHaveBeenCalledWith(update);
  });

  it('IP bloqueado com segredo errado recebe 429 e o contador não cresce mais', async () => {
    const { controller, redis, service } = build();
    redis.store.set(`telegram-webhook:invalid:${IP}`, TELEGRAM_WEBHOOK_MAX_INVALID_ATTEMPTS);

    const err = await controller.webhook(update, 'errado', IP).catch((e: HttpException) => e);

    expect((err as HttpException).getStatus()).toBe(429);
    expect(redis.incrementCounter).not.toHaveBeenCalled();
    expect(service.handleUpdate).not.toHaveBeenCalled();
  });

  it('o bloqueio de um IP não afeta outro IP', async () => {
    const { controller, redis } = build();
    redis.store.set(`telegram-webhook:invalid:${IP}`, TELEGRAM_WEBHOOK_MAX_INVALID_ATTEMPTS);

    await expect(controller.webhook(update, SECRET, '198.51.100.4')).resolves.toEqual({ ok: true });
  });

  it('sem TELEGRAM_WEBHOOK_SECRET configurado, recusa tudo com 403', async () => {
    const { redis } = build();
    const noSecret = new TelegramBotController(
      { handleUpdate: jest.fn() } as unknown as TelegramBotService,
      { get: jest.fn().mockReturnValue(undefined) } as unknown as ConfigService,
      redis as unknown as RedisService,
    );

    await expect(noSecret.webhook(update, SECRET, IP)).rejects.toBeInstanceOf(ForbiddenException);
  });

  describe('idempotência por update_id', () => {
    it('reentrega do mesmo update_id responde 200 sem processar de novo', async () => {
      const { controller, service } = build();

      await expect(controller.webhook(update, SECRET, IP)).resolves.toEqual({ ok: true });
      await expect(controller.webhook(update, SECRET, IP)).resolves.toEqual({
        ok: true,
        duplicate: true,
      });

      expect(service.handleUpdate).toHaveBeenCalledTimes(1);
    });

    it('reserva a chave do update_id por 24 h; update_id diferente é processado', async () => {
      const { controller, redis, service } = build();

      await controller.webhook(update, SECRET, IP);
      await controller.webhook({ update_id: 2 } as TelegramUpdate, SECRET, IP);

      expect(TELEGRAM_UPDATE_DEDUPE_TTL_SECONDS).toBe(24 * 60 * 60);
      expect(redis.claimOnce).toHaveBeenNthCalledWith(
        1,
        'telegram-webhook:update:1',
        TELEGRAM_UPDATE_DEDUPE_TTL_SECONDS,
      );
      expect(redis.claimOnce).toHaveBeenNthCalledWith(
        2,
        'telegram-webhook:update:2',
        TELEGRAM_UPDATE_DEDUPE_TTL_SECONDS,
      );
      expect(service.handleUpdate).toHaveBeenCalledTimes(2);
    });

    it('se o processamento falha, repassa o erro e libera a chave: a reentrega é processada', async () => {
      const { controller, redis, service } = build();
      service.handleUpdate.mockRejectedValueOnce(new Error('banco fora'));

      await expect(controller.webhook(update, SECRET, IP)).rejects.toThrow('banco fora');
      expect(redis.release).toHaveBeenCalledWith('telegram-webhook:update:1');

      await expect(controller.webhook(update, SECRET, IP)).resolves.toEqual({ ok: true });
      expect(service.handleUpdate).toHaveBeenCalledTimes(2);
    });

    it('se só a resposta falhou (trabalho feito), mantém a chave e responde 200', async () => {
      const { controller, redis, service } = build();
      service.handleUpdate.mockRejectedValueOnce(new TelegramReplyError('Falha de rede'));

      await expect(controller.webhook(update, SECRET, IP)).resolves.toEqual({
        ok: true,
        replyFailed: true,
      });
      expect(redis.release).not.toHaveBeenCalled();
    });

    it('segredo inválido não reserva o update_id (ninguém queima o update de outro)', async () => {
      const { controller, redis } = build();

      await expect(controller.webhook(update, 'errado', IP)).rejects.toBeInstanceOf(
        ForbiddenException,
      );

      expect(redis.claimOnce).not.toHaveBeenCalled();
    });

    it('update sem update_id numérico é processado sem passar pelo dedupe', async () => {
      const { controller, redis, service } = build();
      const malformed = {} as TelegramUpdate;

      await expect(controller.webhook(malformed, SECRET, IP)).resolves.toEqual({ ok: true });

      expect(redis.claimOnce).not.toHaveBeenCalled();
      expect(service.handleUpdate).toHaveBeenCalledWith(malformed);
    });
  });
});
