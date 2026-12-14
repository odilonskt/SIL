import type { ConfigService } from '@nestjs/config';
import type { ChatAgent, ChatRunInput } from './agent/chat-agent';
import type { ChatRunSummary } from './agent/chat-ports';
import type { ChatConversationRepository } from './chat-conversation.repository';
import type { ChatRunLockService } from './chat-run-lock.service';
import { buildConversationTitle, ChatbotService } from './chatbot.service';
import type { ChatStreamEvent } from './contract';
import type { ChatbotQuotaGuard } from './quota/chatbot-quota.guard';

const USER = '11111111-1111-4111-8111-111111111111';
const CONV = '33333333-3333-4333-8333-333333333333';
const NOW = new Date('2026-12-11T10:00:00.000Z');

type Script = {
  events: ChatStreamEvent[];
  summary?: Partial<ChatRunSummary>;
  emitEnd?: boolean;
};

function build(script: Script = { events: [{ type: 'text', delta: 'Olá' }] }, env = {}) {
  const inputs: ChatRunInput[] = [];
  const agent = {
    async *run(input: ChatRunInput) {
      inputs.push(input);
      for (const e of script.events) yield e;
      input.onFinish?.({
        outcome: 'completed',
        steps: 1,
        attempts: 1,
        inputTokens: 10,
        outputTokens: 5,
        estimatedCostCents: 0.5,
        ...script.summary,
      });
      if (script.emitEnd !== false) yield { type: 'end' } as ChatStreamEvent;
    },
  } as unknown as ChatAgent;
  const refund = jest.fn().mockResolvedValue(undefined);
  const release = jest.fn().mockResolvedValue(undefined);
  const repo = {
    findOwned: jest.fn().mockResolvedValue({ id: CONV }),
    lastMessages: jest.fn().mockResolvedValue([]),
    createWithUserMessage: jest.fn().mockResolvedValue(CONV),
    addUserMessage: jest.fn().mockResolvedValue(undefined),
    addAssistantMessage: jest.fn().mockResolvedValue(undefined),
    listConversations: jest.fn().mockResolvedValue([]),
    listMessages: jest.fn().mockResolvedValue([]),
    deleteOwned: jest.fn().mockResolvedValue(true),
  };
  const guard = {
    assertCanChat: jest.fn().mockResolvedValue(undefined),
    charge: jest.fn().mockResolvedValue({ refund }),
  };
  const locks = { acquire: jest.fn().mockResolvedValue({ release }) };
  const service = new ChatbotService(
    agent,
    repo as unknown as ChatConversationRepository,
    guard as unknown as ChatbotQuotaGuard,
    locks as unknown as ChatRunLockService,
    { get: (k: string) => (env as Record<string, unknown>)[k] } as unknown as ConfigService,
  );
  return { service, repo, guard, locks, refund, release, inputs };
}

async function drain(events: AsyncGenerator<ChatStreamEvent>): Promise<ChatStreamEvent[]> {
  const out: ChatStreamEvent[] = [];
  for await (const e of events) out.push(e);
  return out;
}

const dto = (text = 'oi', conversationId?: string) => ({ text, conversationId });
const signal = () => new AbortController().signal;

describe('ChatbotService.startRun', () => {
  it('conversa nova: título da 1ª mensagem, mensagem salva antes da execução, assistente salvo no sucesso', async () => {
    const { service, repo, locks, release, inputs } = build();
    const run = await service.startRun(USER, dto('Qual produto divulgar?'), signal());
    expect(repo.createWithUserMessage).toHaveBeenCalledWith(
      USER,
      'Qual produto divulgar?',
      'Qual produto divulgar?',
    );
    expect(locks.acquire).toHaveBeenCalledWith(USER, CONV);
    expect(inputs).toHaveLength(0);
    const events = await drain(run.events);
    expect(events.at(-1)).toEqual({ type: 'end' });
    expect(repo.addAssistantMessage).toHaveBeenCalledWith(
      USER,
      CONV,
      expect.objectContaining({
        text: 'Olá',
        inputTokens: 10,
        outputTokens: 5,
        estimatedCostCents: 0.5,
      }),
    );
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('persiste na mensagem do assistente as mesmas fontes do evento sources (BR-CHAT-015)', async () => {
    const sources = [
      { kind: 'product' as const, id: 'a', label: 'Fone', price: 'R$ 59,90', store: 'Shopee' },
      {
        kind: 'link' as const,
        id: 'cliques-por-categoria',
        label: 'Cliques dos seus links por categoria',
      },
    ];
    const { service, repo } = build({
      events: [
        { type: 'text', delta: 'Achei.' },
        { type: 'sources', sources },
      ],
    });
    const run = await service.startRun(USER, dto('fone', CONV), signal());
    const events = await drain(run.events);

    expect(events.find((e) => e.type === 'sources')).toEqual({ type: 'sources', sources });
    expect(repo.addAssistantMessage).toHaveBeenCalledWith(
      USER,
      CONV,
      expect.objectContaining({ text: 'Achei.', sources }),
    );
  });

  it('sem evento sources a mensagem do assistente fica com fontes vazias', async () => {
    const { service, repo } = build();
    const run = await service.startRun(USER, dto('oi', CONV), signal());
    await drain(run.events);
    expect(repo.addAssistantMessage).toHaveBeenCalledWith(
      USER,
      CONV,
      expect.objectContaining({ sources: [] }),
    );
  });

  it('mensagens: fonte com imagem https volta; imagem http invalida a extra e a fonte é descartada', async () => {
    const { service, repo } = build();
    repo.listMessages.mockResolvedValue([
      {
        id: '00000000-0000-4000-8000-000000000001',
        role: 'ASSISTANT',
        text: 'oi',
        sources: [
          { kind: 'product', id: 'a', label: 'A', imageUrl: 'https://cf.shopee.com.br/a.jpg' },
          { kind: 'product', id: 'b', label: 'B', imageUrl: 'http://x/b.jpg' },
        ],
        createdAt: NOW,
      },
    ]);
    const page = await service.listMessages(USER, CONV, 20);
    expect(page.items[0].sources).toEqual([
      { kind: 'product', id: 'a', label: 'A', imageUrl: 'https://cf.shopee.com.br/a.jpg' },
    ]);
  });

  it('assistente é salvo antes de o `end` chegar ao cliente', async () => {
    const { service, repo } = build();
    const run = await service.startRun(USER, dto(), signal());
    for await (const e of run.events) {
      if (e.type === 'end') expect(repo.addAssistantMessage).toHaveBeenCalledTimes(1);
    }
  });

  it('conversa de outro usuário ou inexistente: 404 sem trava, cota nem escrita', async () => {
    const { service, repo, locks, guard } = build();
    repo.findOwned.mockResolvedValue(null);
    await expect(service.startRun(USER, dto('oi', CONV), signal())).rejects.toMatchObject({
      status: 404,
      response: { code: 'CHAT_CONVERSATION_NOT_FOUND' },
    });
    expect(repo.findOwned).toHaveBeenCalledWith(USER, CONV);
    expect(locks.acquire).not.toHaveBeenCalled();
    expect(guard.charge).not.toHaveBeenCalled();
    expect(repo.addUserMessage).not.toHaveBeenCalled();
  });

  it('trava ativa: 409 e não cobra cota', async () => {
    const { service, locks, guard, repo } = build();
    locks.acquire.mockRejectedValue(Object.assign(new Error('x'), { status: 409 }));
    await expect(service.startRun(USER, dto('oi', CONV), signal())).rejects.toMatchObject({
      status: 409,
    });
    expect(guard.charge).not.toHaveBeenCalled();
    expect(repo.addUserMessage).not.toHaveBeenCalled();
  });

  it('403 e orçamento: a checagem vem antes de ler a conversa', async () => {
    const { service, guard, repo } = build();
    guard.assertCanChat.mockRejectedValue(Object.assign(new Error('x'), { status: 403 }));
    await expect(service.startRun(USER, dto('oi', CONV), signal())).rejects.toMatchObject({
      status: 403,
    });
    expect(repo.findOwned).not.toHaveBeenCalled();
  });

  it('429 de cota: libera a trava e não grava a mensagem', async () => {
    const { service, guard, release, repo } = build();
    guard.charge.mockRejectedValue(Object.assign(new Error('x'), { status: 429 }));
    await expect(service.startRun(USER, dto('oi', CONV), signal())).rejects.toMatchObject({
      status: 429,
    });
    expect(release).toHaveBeenCalledTimes(1);
    expect(repo.addUserMessage).not.toHaveBeenCalled();
  });

  it('falha ao gravar a mensagem do usuário: estorna a cota e libera a trava', async () => {
    const { service, repo, refund, release } = build();
    repo.addUserMessage.mockRejectedValue(new Error('db'));
    await expect(service.startRun(USER, dto('oi', CONV), signal())).rejects.toThrow('db');
    expect(refund).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('estorno que falha não deixa a trava presa: o erro original some, a trava é liberada', async () => {
    const { service, repo, refund, release } = build();
    repo.addUserMessage.mockRejectedValue(new Error('db'));
    refund.mockRejectedValueOnce(new Error('estorno'));
    await expect(service.startRun(USER, dto('oi', CONV), signal())).rejects.toThrow('estorno');
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('histórico vem só do banco (últimas N, escopo userId) e alterna os papéis', async () => {
    const { service, repo, inputs } = build(undefined, { CHAT_MAX_HISTORY_MESSAGES: 4 });
    repo.lastMessages.mockResolvedValue([
      { role: 'ASSISTANT', text: 'resto' },
      { role: 'USER', text: 'a' },
      { role: 'USER', text: 'b' },
      { role: 'ASSISTANT', text: 'c' },
      { role: 'USER', text: 'sem resposta' },
    ]);
    const run = await service.startRun(USER, dto('nova', CONV), signal());
    await drain(run.events);
    expect(repo.lastMessages).toHaveBeenCalledWith(USER, CONV, 4);
    expect(inputs[0].history).toEqual([
      { role: 'user', text: 'a\n\nb' },
      { role: 'assistant', text: 'c' },
    ]);
    expect(inputs[0]).not.toHaveProperty('history.0.userId');
    expect(inputs[0].userId).toBe(USER);
  });

  it('erro na execução: sem linha de assistente; modelo chamado, sem estorno', async () => {
    const { service, repo, refund, release } = build({
      events: [{ type: 'error', code: 'model_failed', message: 'falhou' }],
      summary: { outcome: 'error', errorCode: 'model_failed', attempts: 2 },
    });
    const run = await service.startRun(USER, dto(), signal());
    const events = await drain(run.events);
    expect(events.at(-1)).toEqual({ type: 'end' });
    expect(repo.addAssistantMessage).not.toHaveBeenCalled();
    expect(refund).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('erro antes de chamar o modelo (attempts 0): estorna a cota', async () => {
    const { service, repo, refund } = build({
      events: [{ type: 'error', code: 'not_allowed', message: 'n' }],
      summary: { outcome: 'error', attempts: 0, steps: 0 },
    });
    await drain((await service.startRun(USER, dto(), signal())).events);
    expect(repo.addAssistantMessage).not.toHaveBeenCalled();
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it('cancelamento depois da chamada: sem assistente, sem estorno, trava liberada', async () => {
    const ctrl = new AbortController();
    const { service, repo, refund, release } = build({
      events: [{ type: 'text', delta: 'parcial' }],
      summary: { outcome: 'aborted' },
      emitEnd: false,
    });
    const run = await service.startRun(USER, dto(), ctrl.signal);
    ctrl.abort();
    await drain(run.events);
    expect(repo.addAssistantMessage).not.toHaveBeenCalled();
    expect(refund).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('cancelado no meio da chamada ao modelo (steps 0, attempts 1): não estorna', async () => {
    const { service, refund, release } = build({
      events: [],
      summary: { outcome: 'aborted', steps: 0, attempts: 1 },
      emitEnd: false,
    });
    await drain((await service.startRun(USER, dto(), signal())).events);
    expect(refund).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('falha do provedor (timeout/5xx, attempts 1): não estorna', async () => {
    const { service, refund } = build({
      events: [{ type: 'error', code: 'provider_unavailable', message: 'x' }],
      summary: { outcome: 'error', errorCode: 'provider_unavailable', steps: 0, attempts: 1 },
    });
    await drain((await service.startRun(USER, dto(), signal())).events);
    expect(refund).not.toHaveBeenCalled();
  });

  it('cancelado antes de qualquer despacho (attempts 0): estorna uma única vez', async () => {
    const { service, refund } = build({
      events: [],
      summary: { outcome: 'aborted', steps: 0, attempts: 0 },
      emitEnd: false,
    });
    const run = await service.startRun(USER, dto(), signal());
    await drain(run.events);
    await run.dispose();
    expect(refund).toHaveBeenCalledTimes(1);
  });

  it('execução iniciada e interrompida sem resumo: não estorna (o modelo pode ter sido chamado)', async () => {
    const { service, refund, release } = build({
      events: [
        { type: 'text', delta: 'a' },
        { type: 'text', delta: 'b' },
      ],
    });
    const run = await service.startRun(USER, dto(), signal());
    for await (const _e of run.events) break;
    expect(refund).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('dispose sem ter iterado (cliente caiu antes): estorna e libera uma única vez', async () => {
    const { service, refund, release } = build();
    const run = await service.startRun(USER, dto(), signal());
    await run.dispose();
    await run.dispose();
    expect(refund).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('falha ao gravar o assistente não derruba o stream', async () => {
    const { service, repo } = build();
    repo.addAssistantMessage.mockRejectedValue(new Error('db'));
    const events = await drain((await service.startRun(USER, dto(), signal())).events);
    expect(events.at(-1)).toEqual({ type: 'end' });
  });
});

describe('ChatbotService listagem e exclusão', () => {
  const row = (i: number) => ({
    id: `00000000-0000-4000-8000-00000000000${i}`,
    title: `t${i}`,
    createdAt: NOW,
    lastMessageAt: new Date(NOW.getTime() - i * 1000),
  });

  it('lista vazia: items [] sem cursor', async () => {
    const { service } = build();
    expect(await service.listConversations(USER, 20)).toEqual({ items: [] });
  });

  it('página cheia devolve nextCursor e a próxima página usa o cursor decodificado', async () => {
    const { service, repo } = build();
    repo.listConversations.mockResolvedValue([row(1), row(2), row(3)]);
    const page = await service.listConversations(USER, 2);
    expect(page.items.map((i) => i.id)).toEqual([row(1).id, row(2).id]);
    expect(page.nextCursor).toBeDefined();
    repo.listConversations.mockResolvedValue([row(3)]);
    const next = await service.listConversations(USER, 2, page.nextCursor);
    expect(repo.listConversations).toHaveBeenLastCalledWith(USER, 2, {
      at: row(2).lastMessageAt,
      id: row(2).id,
    });
    expect(next.nextCursor).toBeUndefined();
  });

  it('cursor inválido: 400 CHAT_INVALID_CURSOR', async () => {
    const { service } = build();
    await expect(service.listConversations(USER, 20, 'lixo')).rejects.toMatchObject({
      status: 400,
      response: { code: 'CHAT_INVALID_CURSOR' },
    });
  });

  it('limite acima de 50 é rebaixado a 50', async () => {
    const { service, repo } = build();
    await service.listConversations(USER, 500);
    expect(repo.listConversations).toHaveBeenCalledWith(USER, 50, undefined);
  });

  it('mensagens de conversa alheia: 404 sem consultar mensagens', async () => {
    const { service, repo } = build();
    repo.findOwned.mockResolvedValue(null);
    await expect(service.listMessages(USER, CONV, 20)).rejects.toMatchObject({ status: 404 });
    expect(repo.listMessages).not.toHaveBeenCalled();
  });

  it('mensagens: papel minúsculo e fontes inválidas descartadas', async () => {
    const { service, repo } = build();
    repo.listMessages.mockResolvedValue([
      {
        id: '00000000-0000-4000-8000-000000000001',
        role: 'ASSISTANT',
        text: 'oi',
        sources: [{ kind: 'product', id: 'p1', label: 'Tênis' }, { kind: 'x' }],
        createdAt: NOW,
      },
    ]);
    const page = await service.listMessages(USER, CONV, 20);
    expect(page.items[0]).toMatchObject({
      role: 'assistant',
      sources: [{ kind: 'product', id: 'p1', label: 'Tênis' }],
    });
  });

  it('exclusão: dono apaga; alheia ou inexistente dá 404', async () => {
    const { service, repo } = build();
    await expect(service.deleteConversation(USER, CONV)).resolves.toBeUndefined();
    expect(repo.deleteOwned).toHaveBeenCalledWith(USER, CONV);
    repo.deleteOwned.mockResolvedValue(false);
    await expect(service.deleteConversation(USER, CONV)).rejects.toMatchObject({ status: 404 });
  });
});

describe('buildConversationTitle', () => {
  it('limita a 80 caracteres e sanitiza controle e quebras', () => {
    expect(buildConversationTitle('a'.repeat(200))).toHaveLength(80);
    expect(buildConversationTitle('oi\u0000\n\n  tudo   bem')).toBe('oi tudo bem');
  });
  it('não corta um par substituto ao meio', () => {
    const title = buildConversationTitle('😀'.repeat(100));
    expect(Array.from(title)).toHaveLength(80);
  });
});
