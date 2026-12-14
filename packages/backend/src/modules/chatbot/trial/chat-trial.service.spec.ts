import type { RedisService } from '../../shared/redis/redis.service';
import { chatPlanOfferSchema, buildChatPlanOffer } from './chat-plan-offer';
import { ChatTrialService } from './chat-trial.service';

/** Redis falso com a semântica de `SET NX` (a corrida de verdade é do Redis; aqui vale o contrato de uso). */
function fakeRedis(opts: { down?: boolean } = {}) {
  const store = new Map<string, string>();
  const fail = () => {
    if (opts.down) throw new Error('ECONNREFUSED');
  };
  const client = {
    set: jest.fn(async (key: string, value: string, mode: string) => {
      fail();
      expect(mode).toBe('NX');
      if (store.has(key)) return null;
      store.set(key, value);
      return 'OK';
    }),
    del: jest.fn(async (key: string) => {
      fail();
      return store.delete(key) ? 1 : 0;
    }),
    exists: jest.fn(async (key: string) => {
      fail();
      return store.has(key) ? 1 : 0;
    }),
  };
  return { store, client, service: new ChatTrialService({ client } as unknown as RedisService) };
}

describe('ChatTrialService (BR-CHAT-021)', () => {
  it('primeiro uso marca uma vez; o segundo recebe null (já usado)', async () => {
    const { service, store } = fakeRedis();
    expect(await service.claim('u1')).not.toBeNull();
    expect(await service.claim('u1')).toBeNull();
    expect([...store.keys()]).toEqual(['chat:trial:used:u1']);
  });

  it('corrida: duas requisições simultâneas, só uma marca', async () => {
    const { service } = fakeRedis();
    const results = await Promise.all([service.claim('u1'), service.claim('u1')]);
    expect(results.filter((r) => r !== null)).toHaveLength(1);
  });

  it('o teste é por usuário: outro usuário tem o seu', async () => {
    const { service } = fakeRedis();
    await service.claim('u1');
    expect(await service.isUsed('u2')).toBe(false);
    expect(await service.claim('u2')).not.toBeNull();
    expect(await service.isUsed('u1')).toBe(true);
  });

  it('userId hostil só vira parte da chave, nunca comando', async () => {
    const { service, store } = fakeRedis();
    await service.claim('u1 NX\r\nFLUSHALL');
    expect([...store.keys()]).toEqual(['chat:trial:used:u1 NX\r\nFLUSHALL']);
  });

  it('release devolve o teste e é idempotente', async () => {
    const { service, client } = fakeRedis();
    const claim = await service.claim('u1');
    await claim?.release();
    await claim?.release();
    expect(client.del).toHaveBeenCalledTimes(1);
    expect(await service.isUsed('u1')).toBe(false);
  });

  it('Redis fora: claim e isUsed falham fechado com 503', async () => {
    const { service } = fakeRedis({ down: true });
    await expect(service.claim('u1')).rejects.toMatchObject({ status: 503 });
    await expect(service.isUsed('u1')).rejects.toMatchObject({ status: 503 });
  });

  it('Redis fora ao devolver: não lança (teste fica consumido)', async () => {
    const { service, client } = fakeRedis();
    const claim = await service.claim('u1');
    client.del.mockRejectedValueOnce(new Error('down'));
    await expect(claim?.release()).resolves.toBeUndefined();
  });
});

describe('oferta de plano (BR-CHAT-022)', () => {
  it('traz a pergunta, o link de planos e o roteiro dos bots, sem promessa nem número', () => {
    const offer = buildChatPlanOffer();
    expect(chatPlanOfferSchema.safeParse(offer).success).toBe(true);
    expect(offer.plansPath).toBe('/precos');
    expect(offer.onboarding.map((s) => s.path)).toEqual([
      '/bots/telegram',
      '/bots/discord',
      '/bots/whatsapp',
    ]);
    const text = JSON.stringify(offer);
    expect(text).not.toMatch(/\d|%|garant|comiss|vend|resultado|últim|agora ou/i);
  });

  it('o schema recusa pergunta alterada e caminho externo', () => {
    const offer = buildChatPlanOffer();
    expect(chatPlanOfferSchema.safeParse({ ...offer, question: 'Compre já!' }).success).toBe(false);
    expect(
      chatPlanOfferSchema.safeParse({
        ...offer,
        onboarding: [{ label: 'x', path: 'https://evil.example/' }],
      }).success,
    ).toBe(false);
  });
});
