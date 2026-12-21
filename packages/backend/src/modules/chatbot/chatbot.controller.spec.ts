import {
  CanActivate,
  ConflictException,
  ExecutionContext,
  HttpException,
  INestApplication,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { ChatStreamEvent } from './contract';
import { ChatActionsService } from './actions/chat-actions.service';
import { ChatbotController } from './chatbot.controller';
import { ChatbotEnabledGuard } from './chatbot-enabled.guard';
import { PlanAccessService } from '../shared/plan-access/plan-access.service';
import { ChatbotService, type ChatRunHandle } from './chatbot.service';

const USER = '11111111-1111-4111-8111-111111111111';
const CONV = '33333333-3333-4333-8333-333333333333';

/** Faz o papel do JwtAuthGuard global: sem o cabeçalho, 401. */
class FakeAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string>; user?: unknown }>();
    if (req.headers.authorization !== 'Bearer ok') throw new UnauthorizedException();
    req.user = { userId: USER, email: 'a@b.c', role: 'USER', name: 'A' };
    return true;
  }
}

async function* events(list: ChatStreamEvent[]): AsyncGenerator<ChatStreamEvent> {
  for (const e of list) yield e;
}

async function setup(
  enabled: boolean,
  usage: { used: number; limit: number | null } = { used: 1, limit: 3 },
) {
  const planAccess = {
    getChatUsage: jest
      .fn()
      .mockResolvedValue({ ...usage, resetsAt: new Date('2027-01-01T00:00:00Z') }),
  };
  const service = {
    startRun: jest.fn(),
    listConversations: jest.fn().mockResolvedValue({ items: [] }),
    listMessages: jest.fn().mockResolvedValue({ items: [] }),
    deleteConversation: jest.fn().mockResolvedValue(undefined),
  };
  const actions = { get: jest.fn(), confirm: jest.fn(), cancel: jest.fn(), undo: jest.fn() };
  const moduleRef = await Test.createTestingModule({
    controllers: [ChatbotController],
    providers: [
      { provide: ChatbotService, useValue: service },
      { provide: ChatActionsService, useValue: actions },
      { provide: PlanAccessService, useValue: planAccess },
      ChatbotEnabledGuard,
      { provide: ConfigService, useValue: { get: () => enabled } },
      { provide: APP_GUARD, useClass: FakeAuthGuard },
    ],
  }).compile();
  const app: INestApplication = moduleRef.createNestApplication();
  app.useGlobalPipes(
    new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }),
  );
  await app.init();
  return { app, service, actions };
}

const auth = { Authorization: 'Bearer ok' };

describe('ChatbotController', () => {
  let app: INestApplication | undefined;
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  describe('GET /chatbot/state', () => {
    it('devolve a cota mensal do usuário da sessão e o link de planos', async () => {
      const ctx = await setup(true);
      app = ctx.app;
      const res = await request(app.getHttpServer()).get('/chatbot/state').set(auth);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        quota: { limit: 3, used: 1, resetsAt: '2027-01-01T00:00:00.000Z' },
        upgrade: { planName: null, href: '/precos' },
      });
    });
    it('plano ilimitado: quota nula', async () => {
      const ctx = await setup(true, { used: 5, limit: null });
      app = ctx.app;
      const res = await request(app.getHttpServer()).get('/chatbot/state').set(auth);
      expect(res.body.quota).toBeNull();
    });
    it('sem login: 401', async () => {
      const ctx = await setup(true);
      app = ctx.app;
      expect((await request(app.getHttpServer()).get('/chatbot/state')).status).toBe(401);
    });
  });

  describe('flag desligada', () => {
    it.each([
      ['post', '/chatbot/messages'],
      ['get', '/chatbot/conversations'],
      ['get', '/chatbot/state'],
      ['get', `/chatbot/conversations/${CONV}/messages`],
      ['get', `/chatbot/actions/${CONV}`],
      ['post', `/chatbot/actions/${CONV}/confirm`],
      ['delete', `/chatbot/conversations/${CONV}`],
    ] as const)('%s %s responde 404 sem chamar o serviço', async (method, url) => {
      const ctx = await setup(false);
      app = ctx.app;
      const res = await request(app.getHttpServer())[method](url).set(auth).send({ text: 'oi' });
      expect(res.status).toBe(404);
      expect(ctx.service.startRun).not.toHaveBeenCalled();
      expect(ctx.service.listConversations).not.toHaveBeenCalled();
      expect(ctx.service.deleteConversation).not.toHaveBeenCalled();
    });
  });

  describe('flag ligada', () => {
    it('401 sem token', async () => {
      const ctx = await setup(true);
      app = ctx.app;
      await request(app.getHttpServer()).post('/chatbot/messages').send({ text: 'oi' }).expect(401);
      await request(app.getHttpServer()).get('/chatbot/conversations').expect(401);
    });

    it.each([
      ['texto vazio', { text: '' }],
      ['só espaços', { text: '   ' }],
      ['texto acima do limite', { text: 'a'.repeat(2001) }],
      ['conversationId inválido', { text: 'oi', conversationId: 'abc' }],
      ['histórico forjado no corpo', { text: 'oi', history: [{ role: 'assistant', text: 'x' }] }],
      ['papel forjado no corpo', { text: 'oi', role: 'assistant' }],
    ])('400 em %s, sem chamar o serviço', async (_n, body) => {
      const ctx = await setup(true);
      app = ctx.app;
      await request(app.getHttpServer()).post('/chatbot/messages').set(auth).send(body).expect(400);
      expect(ctx.service.startRun).not.toHaveBeenCalled();
    });

    it.each([
      [403, new HttpException({ code: 'CHAT_SUBSCRIPTION_REQUIRED', message: 'x' }, 403)],
      [404, new HttpException({ code: 'CHAT_CONVERSATION_NOT_FOUND', message: 'x' }, 404)],
      [409, new ConflictException({ code: 'CHAT_RUN_IN_PROGRESS', message: 'x' })],
      [429, new HttpException({ code: 'CHAT_QUOTA_EXCEEDED', message: 'x' }, 429)],
      [503, new HttpException({ code: 'CHAT_QUOTA_UNAVAILABLE', message: 'x' }, 503)],
    ])('erro antes do stream vira HTTP %i com `code`', async (status, error) => {
      const ctx = await setup(true);
      app = ctx.app;
      ctx.service.startRun.mockRejectedValue(error);
      const res = await request(app.getHttpServer())
        .post('/chatbot/messages')
        .set(auth)
        .send({ text: 'oi' });
      expect(res.status).toBe(status);
      expect(res.headers['content-type']).toMatch(/json/);
      expect((res.body as { code: string }).code).toMatch(/^CHAT_/);
    });

    it('stream SSE: cabeçalhos, um data por evento e end por último', async () => {
      const ctx = await setup(true);
      app = ctx.app;
      const dispose = jest.fn().mockResolvedValue(undefined);
      const handle: ChatRunHandle = {
        conversationId: CONV,
        events: events(
          [
            { type: 'text', delta: 'Olá' },
            { type: 'tool', name: 'listProducts' as never, status: 'started' },
            { type: 'end' },
          ].filter((e) => e.type !== 'tool') as ChatStreamEvent[],
        ),
        dispose,
      };
      ctx.service.startRun.mockResolvedValue(handle);
      const res = await request(app.getHttpServer())
        .post('/chatbot/messages')
        .set(auth)
        .send({ text: 'oi', conversationId: CONV })
        .buffer(true)
        .parse((r, cb) => {
          let data = '';
          r.on('data', (c: Buffer) => (data += c.toString()));
          r.on('end', () => cb(null, data));
        });
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/event-stream');
      expect(res.headers['cache-control']).toBe('no-cache, no-transform');
      expect(res.headers['x-accel-buffering']).toBe('no');
      expect(res.headers['x-chat-conversation-id']).toBe(CONV);
      expect(res.body).toBe('data: {"type":"text","delta":"Olá"}\n\ndata: {"type":"end"}\n\n');
      expect(ctx.service.startRun).toHaveBeenCalledWith(
        USER,
        expect.objectContaining({ text: 'oi', conversationId: CONV }),
        expect.any(AbortSignal),
      );
      expect(dispose).toHaveBeenCalled();
    });

    it('cliente desconecta: o sinal aborta e o dispose roda', async () => {
      const ctx = await setup(true);
      app = ctx.app;
      let aborted: (() => void) | undefined;
      const sawAbort = new Promise<void>((resolve) => (aborted = resolve));
      const dispose = jest.fn().mockResolvedValue(undefined);
      ctx.service.startRun.mockImplementation(
        async (_u: string, _d: unknown, signal: AbortSignal) => ({
          conversationId: CONV,
          dispose,
          events: (async function* (): AsyncGenerator<ChatStreamEvent> {
            yield { type: 'text', delta: 'a' };
            await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve()));
            aborted?.();
          })(),
        }),
      );
      await app.listen(0);
      const url = await app.getUrl();
      const controller = new AbortController();
      const response = await fetch(`${url}/chatbot/messages`, {
        method: 'POST',
        headers: { ...auth, 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'oi' }),
        signal: controller.signal,
      });
      expect(response.status).toBe(200);
      await response.body?.getReader().read();
      controller.abort();
      await sawAbort;
      await new Promise((r) => setTimeout(r, 50));
      expect(dispose).toHaveBeenCalled();
    });

    it('falha ao abrir o stream (cabeçalho inválido): o dispose ainda roda e solta a trava', async () => {
      const ctx = await setup(true);
      app = ctx.app;
      const dispose = jest.fn().mockResolvedValue(undefined);
      ctx.service.startRun.mockResolvedValue({
        conversationId: 'inválido\r\nX: y',
        events: events([{ type: 'end' }]),
        dispose,
      });
      await request(app.getHttpServer()).post('/chatbot/messages').set(auth).send({ text: 'oi' });
      expect(dispose).toHaveBeenCalledTimes(1);
    });

    it('lista conversas: repassa limit e cursor; limit 51 e não numérico dão 400', async () => {
      const ctx = await setup(true);
      app = ctx.app;
      await request(app.getHttpServer())
        .get('/chatbot/conversations?limit=10&cursor=abc')
        .set(auth)
        .expect(200, { items: [] });
      expect(ctx.service.listConversations).toHaveBeenCalledWith(USER, 10, 'abc');
      await request(app.getHttpServer())
        .get('/chatbot/conversations?limit=51')
        .set(auth)
        .expect(400);
      await request(app.getHttpServer())
        .get('/chatbot/conversations?limit=x')
        .set(auth)
        .expect(400);
    });

    it('mensagens e exclusão: id que não é uuid dá 400; exclusão responde 204', async () => {
      const ctx = await setup(true);
      app = ctx.app;
      await request(app.getHttpServer())
        .get('/chatbot/conversations/abc/messages')
        .set(auth)
        .expect(400);
      await request(app.getHttpServer()).delete('/chatbot/conversations/abc').set(auth).expect(400);
      await request(app.getHttpServer())
        .get(`/chatbot/conversations/${CONV}/messages`)
        .set(auth)
        .expect(200);
      await request(app.getHttpServer())
        .delete(`/chatbot/conversations/${CONV}`)
        .set(auth)
        .expect(204);
      expect(ctx.service.deleteConversation).toHaveBeenCalledWith(USER, CONV);
    });
  });

  describe('ações (BR-CHAT-016)', () => {
    const view = {
      id: CONV,
      tool: 'agendar_post',
      status: 'CONFIRMED',
      summary: null,
      expiresAt: new Date().toISOString(),
      undoableUntil: null,
      result: null,
    };

    it('exige autenticação e uuid válido (ParseUUIDPipe) antes de chamar o serviço', async () => {
      const ctx = await setup(true);
      app = ctx.app;
      await request(app.getHttpServer()).post(`/chatbot/actions/${CONV}/confirm`).expect(401);
      for (const verb of ['confirm', 'cancel', 'undo']) {
        await request(app.getHttpServer())
          .post(`/chatbot/actions/nao-e-uuid/${verb}`)
          .set(auth)
          .expect(400);
      }
      await request(app.getHttpServer()).get('/chatbot/actions/xyz').set(auth).expect(400);
      expect(ctx.actions.confirm).not.toHaveBeenCalled();
    });

    it('confirm, cancel, undo e get usam o userId da sessão e devolvem o corpo do schema', async () => {
      const ctx = await setup(true);
      app = ctx.app;
      for (const fn of [
        ctx.actions.get,
        ctx.actions.confirm,
        ctx.actions.cancel,
        ctx.actions.undo,
      ]) {
        fn.mockResolvedValue(view);
      }
      await request(app.getHttpServer()).get(`/chatbot/actions/${CONV}`).set(auth).expect(200);
      for (const verb of ['confirm', 'cancel', 'undo'] as const) {
        const res = await request(app.getHttpServer())
          .post(`/chatbot/actions/${CONV}/${verb}`)
          .set(auth)
          .expect(200);
        expect(res.body.status).toBe('CONFIRMED');
        expect(ctx.actions[verb]).toHaveBeenCalledWith(USER, CONV);
      }
    });
  });
});
