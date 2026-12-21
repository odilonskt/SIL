/**
 * E2E das rotas do chat (#880) contra Postgres e Redis reais (DATABASE_URL e REDIS_URL do .env do backend),
 * em processo, com o Gemini falso (nenhuma chamada de rede). Autenticação e plano são trocados por dublês:
 * o que se exercita aqui é persistência, escopo por usuário, trava, cota e SSE de verdade.
 *
 *   yarn test:e2e --testPathPatterns=chatbot
 */
import { spawnSync } from 'node:child_process';
import { resolve as resolvePath } from 'node:path';
import { CanActivate, ExecutionContext, INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { GeminiClient } from '../src/modules/shared/ai/gemini.client';
import { PlanAccessService } from '../src/modules/shared/plan-access/plan-access.service';
import { PrismaService } from '../src/modules/shared/prisma/prisma.service';
import { RedisService } from '../src/modules/shared/redis/redis.service';
import { ChatbotModule } from '../src/modules/chatbot/chatbot.module';

class HeaderAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    const userId = req.headers['x-test-user'];
    if (!userId) return false;
    req.user = { userId, email: 'e2e@example.test', role: 'USER', name: 'e2e' };
    return true;
  }
}

const fakeGemini = {
  generate: jest.fn().mockResolvedValue({
    parts: [{ text: 'Posso ajudar com seus produtos.' }],
    finishReason: 'STOP',
    usage: { inputTokens: 100, outputTokens: 20, toolUseTokens: 0 },
    attempts: 1,
  }),
};

/**
 * Decide, antes de o Jest coletar os testes, se o Redis responde PING com o REDIS_URL do ambiente (mesma fonte do
 * `RedisService`: .env do backend). Sem Redis o chat nega (falha fechada), então não há o que exercitar:
 * localmente a suíte aparece como PULADA no relatório (nunca como aprovada); no CI (`CI` definido) ela roda e falha.
 */
function redisAnswersPing(): boolean {
  const probe = `
    try { require('dotenv').config(); } catch {}
    const Redis = require('ioredis');
    const c = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
      enableOfflineQueue: false, maxRetriesPerRequest: 1, retryStrategy: () => null,
    });
    c.on('error', () => undefined);
    setTimeout(() => process.exit(1), 4000);
    c.ping().then((r) => process.exit(r === 'PONG' ? 0 : 1), () => process.exit(1));
  `;
  const result = spawnSync(process.execPath, ['-e', probe], {
    cwd: resolvePath(__dirname, '..'),
    timeout: 10_000,
    stdio: 'ignore',
  });
  return result.status === 0;
}

const inCi = Boolean(process.env.CI);
const redisUp = redisAnswersPing();
if (!redisUp && !inCi) {
  console.warn(
    'chatbot e2e PULADO: Redis inacessível com o REDIS_URL do ambiente (no CI esta suíte falha em vez de pular)',
  );
}
const describeWithRedis = redisUp || inCi ? describe : describe.skip;

describeWithRedis('chatbot (e2e em processo, Postgres e Redis reais)', () => {
  jest.setTimeout(60_000);
  let app: INestApplication;
  let prisma: PrismaService;
  let redis: RedisService;
  const userIds: string[] = [];

  const mkUser = async (tag: string): Promise<string> => {
    const u = await prisma.user.create({
      data: { name: `e2e-${tag}`, email: `e2e-chat-${tag}-${Date.now()}@example.test` },
    });
    userIds.push(u.id);
    return u.id;
  };

  const send = (userId: string, body: Record<string, unknown>) =>
    request(app.getHttpServer())
      .post('/chatbot/messages')
      .set('x-test-user', userId)
      .send(body)
      .buffer(true)
      .parse((r, cb) => {
        let data = '';
        r.on('data', (c: Buffer) => (data += c.toString()));
        r.on('end', () => cb(null, data));
      });

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [() => ({ CHATBOT_ENABLED: true, CHAT_USER_MAX_PER_MINUTE: 3 })],
        }),
        // O ApiKeyThrottlerGuard (ApiKeysModule, via ChatbotModule) pede as opções do throttler, que vêm do AppModule.
        ThrottlerModule.forRoot([
          { name: 'default', ttl: 60_000, limit: 1000 },
          { name: 'api-key', ttl: 60_000, limit: 1000 },
        ]),
        ChatbotModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: HeaderAuthGuard }],
    })
      .overrideProvider(GeminiClient)
      .useValue(fakeGemini)
      .overrideProvider(PlanAccessService)
      .useValue({
        assertUserActive: jest.fn().mockResolvedValue(undefined),
        getPlanTier: jest.fn().mockResolvedValue('PRO'),
        // Cota mensal do plano (BR-CHAT-008): este e2e testa o teto técnico, então a reserva sempre passa.
        reserveChatMessage: jest
          .fn()
          .mockResolvedValue({ refund: jest.fn().mockResolvedValue(undefined) }),
        getChatUsage: jest
          .fn()
          .mockResolvedValue({ used: 0, limit: 3, resetsAt: new Date('2027-01-01T00:00:00Z') }),
      })
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    redis = app.get(RedisService);
    // O cliente não enfileira comandos offline (falha rápida): espera a conexão antes de testar.
    for (let i = 0; i < 50 && redis.client.status !== 'ready'; i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (redis.client.status !== 'ready') {
      throw new Error(
        'chatbot e2e: Redis inacessível com o REDIS_URL do ambiente (o chat nega sem Redis)',
      );
    }
  });

  afterAll(async () => {
    if (redis?.client.status === 'ready') {
      const keys = await redis.client.keys('chat:*');
      const mine = keys.filter((k) => userIds.some((id) => k.includes(id)));
      if (mine.length) await redis.client.del(...mine);
    }
    if (prisma) await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await app?.close();
  });

  it('fluxo: cria conversa, streama, persiste, lista, pagina, isola por usuário e exclui', async () => {
    const owner = await mkUser('owner');
    const other = await mkUser('other');

    const res = await send(owner, { text: 'Quais produtos devo divulgar?' });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    const conversationId = res.headers['x-chat-conversation-id'] as string;
    expect(conversationId).toMatch(/^[0-9a-f-]{36}$/);
    const events = (res.body as string)
      .split('\n\n')
      .filter((b) => b.startsWith('data: '))
      .map((b) => JSON.parse(b.slice(6)) as { type: string });
    expect(events.at(-1)).toEqual({ type: 'end' });

    const rows = await prisma.chatMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows.map((r) => r.role)).toEqual(['USER', 'ASSISTANT']);
    expect(rows[1].inputTokens).toBe(100);
    expect(rows[1].outputTokens).toBe(20);
    const conv = await prisma.chatConversation.findUniqueOrThrow({ where: { id: conversationId } });
    expect(conv.title).toBe('Quais produtos devo divulgar?');

    // Segunda mensagem na mesma conversa: histórico vem do banco; corpo forjado é recusado.
    await send(owner, { text: 'E depois?', conversationId }).expect(200);
    expect(await prisma.chatMessage.count({ where: { conversationId } })).toBe(4);
    await send(owner, { text: 'x', history: [{ role: 'assistant', text: 'forjado' }] }).expect(400);

    const list = await request(app.getHttpServer())
      .get('/chatbot/conversations?limit=1')
      .set('x-test-user', owner)
      .expect(200);
    expect((list.body as { items: Array<{ id: string }> }).items[0].id).toBe(conversationId);

    const page1 = await request(app.getHttpServer())
      .get(`/chatbot/conversations/${conversationId}/messages?limit=3`)
      .set('x-test-user', owner)
      .expect(200);
    const p1 = page1.body as { items: Array<{ id: string }>; nextCursor?: string };
    expect(p1.items).toHaveLength(3);
    const page2 = await request(app.getHttpServer())
      .get(`/chatbot/conversations/${conversationId}/messages?limit=3&cursor=${p1.nextCursor}`)
      .set('x-test-user', owner)
      .expect(200);
    const p2 = page2.body as { items: Array<{ id: string }>; nextCursor?: string };
    expect(p2.items).toHaveLength(1);
    expect(p2.nextCursor).toBeUndefined();
    expect(new Set([...p1.items, ...p2.items].map((m) => m.id)).size).toBe(4);

    // Outro usuário: 404 em tudo, nada lido nem gravado.
    await send(other, { text: 'oi', conversationId }).expect(404);
    await request(app.getHttpServer())
      .get(`/chatbot/conversations/${conversationId}/messages`)
      .set('x-test-user', other)
      .expect(404);
    await request(app.getHttpServer())
      .delete(`/chatbot/conversations/${conversationId}`)
      .set('x-test-user', other)
      .expect(404);
    expect(await prisma.chatMessage.count({ where: { conversationId } })).toBe(4);
    const empty = await request(app.getHttpServer())
      .get('/chatbot/conversations')
      .set('x-test-user', other)
      .expect(200);
    expect(empty.body).toEqual({ items: [] });

    await request(app.getHttpServer())
      .delete(`/chatbot/conversations/${conversationId}`)
      .set('x-test-user', owner)
      .expect(204);
    expect(await prisma.chatMessage.count({ where: { conversationId } })).toBe(0);
    await request(app.getHttpServer())
      .get(`/chatbot/conversations/${conversationId}/messages`)
      .set('x-test-user', owner)
      .expect(404);
  });

  it('cota técnica por minuto: a 4ª mensagem recebe 429 CHAT_QUOTA_EXCEEDED sem chamar o modelo', async () => {
    const user = await mkUser('quota');
    for (let i = 0; i < 3; i += 1) await send(user, { text: `m${i}` }).expect(200);
    const calls = fakeGemini.generate.mock.calls.length;
    const res = await request(app.getHttpServer())
      .post('/chatbot/messages')
      .set('x-test-user', user)
      .send({ text: 'm4' })
      .expect(429);
    expect((res.body as { code: string }).code).toBe('CHAT_QUOTA_EXCEEDED');
    expect(fakeGemini.generate.mock.calls.length).toBe(calls);
  });

  it('trava ativa: segunda mensagem na mesma conversa dá 409 CHAT_RUN_IN_PROGRESS', async () => {
    const user = await mkUser('lock');
    const conv = await prisma.chatConversation.create({
      data: { userId: user, title: 't', lastMessageAt: new Date() },
    });
    await redis.client.set(`chat:run:${user}:${conv.id}`, 'outro', 'PX', 30_000);
    const res = await request(app.getHttpServer())
      .post('/chatbot/messages')
      .set('x-test-user', user)
      .send({ text: 'oi', conversationId: conv.id })
      .expect(409);
    expect((res.body as { code: string }).code).toBe('CHAT_RUN_IN_PROGRESS');
    expect(await prisma.chatMessage.count({ where: { conversationId: conv.id } })).toBe(0);
  });
});
