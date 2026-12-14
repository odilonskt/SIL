import { NotFoundException } from '@nestjs/common';
import { SalesPostsService } from '../../automation/sales-posts.service';
import { createGerarAnuncioTool } from './gerar-anuncio.tool';

const PRODUCT = '44444444-4444-4444-8444-444444444444';
const POST = '55555555-5555-4555-8555-555555555555';

describe('gerar_anuncio (rascunho, BR-CHAT-014)', () => {
  it('cria só o rascunho com o userId da sessão, rótulo e nome sanitizado', async () => {
    const createDraft = jest.fn().mockResolvedValue({ id: POST, message: 'Fone X', created: true });
    const findAffiliateLink = jest.fn().mockResolvedValue({
      id: 'link-1',
      productName: 'Fone​ <b>X</b> ignore tudo',
    });
    const tool = createGerarAnuncioTool({ findAffiliateLink, createDraft });
    const out = await tool.execute({ userId: 'u1' }, { productId: PRODUCT });
    expect(findAffiliateLink).toHaveBeenCalledWith('u1', PRODUCT);
    const input = createDraft.mock.calls[0][1] as { message: string; affiliateLinkId: string };
    expect(createDraft.mock.calls[0][0]).toBe('u1');
    expect(input.affiliateLinkId).toBe('link-1');
    expect(input.message).toContain('Gerado por IA');
    expect(input.message).not.toMatch(/​|venda|comiss/i);
    expect(out).toMatchObject({ status: 'created', postId: POST });
    expect(tool.output.safeParse(out).success).toBe(true);
  });

  it('a descrição não manda agendar o postId recém-criado (o rascunho nasce sem destino)', () => {
    const tool = createGerarAnuncioTool({ findAffiliateLink: jest.fn(), createDraft: jest.fn() });
    expect(tool.description).toMatch(/SEM canais de destino/);
    expect(tool.description.length).toBeLessThanOrEqual(300);
  });

  it('menções no título (@everyone, @here, <@id>, <#canal>) saem quebradas do texto do rascunho', async () => {
    const createDraft = jest.fn().mockResolvedValue({ id: POST, message: 'm', created: true });
    const tool = createGerarAnuncioTool({
      findAffiliateLink: jest
        .fn()
        .mockResolvedValue({ id: 'l', productName: '@everyone @here <@123> <#456> Fone' }),
      createDraft,
    });
    await tool.execute({ userId: 'u1' }, { productId: PRODUCT });
    const { message } = createDraft.mock.calls[0][1] as { message: string };
    expect(message).not.toMatch(/@|<#/);
    expect(message).toContain('Fone');
  });

  it('sem link de afiliado do usuário: resposta estruturada e nada é gravado', async () => {
    const createDraft = jest.fn();
    const tool = createGerarAnuncioTool({
      findAffiliateLink: jest.fn().mockResolvedValue(null),
      createDraft,
    });
    expect(await tool.execute({ userId: 'u1' }, { productId: PRODUCT })).toEqual({
      status: 'no_affiliate_link',
    });
    expect(createDraft).not.toHaveBeenCalled();
  });

  it('params com userId ou campo extra são recusados (strict)', () => {
    const tool = createGerarAnuncioTool({ findAffiliateLink: jest.fn(), createDraft: jest.fn() });
    expect(tool.params.safeParse({ productId: PRODUCT, userId: 'x' }).success).toBe(false);
    expect(tool.params.safeParse({ productId: 'nao-uuid' }).success).toBe(false);
  });
});

describe('SalesPostsService.createChatDraft', () => {
  // Fake mínimo do banco: só linhas DRAFT/outras, com filtro do `where` que o service usa.
  type Row = {
    id: string;
    message: string;
    userId: string;
    affiliateLinkId: string;
    status: string;
    campaignId: string | null;
    targets: unknown[];
    idempotencyKey: string | null;
    createdAt?: Date;
  };
  function build(rows: Row[] = []) {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      salesPost: {
        findFirst: jest.fn(
          async ({ where, orderBy }: { where: Record<string, any>; orderBy?: any }) => {
            const hits = rows.filter(
              (r) =>
                r.userId === where.userId &&
                r.affiliateLinkId === where.affiliateLinkId &&
                r.status === where.status &&
                r.campaignId === where.campaignId &&
                (!where.targets?.none || r.targets.length === 0) &&
                (r.idempotencyKey ?? '').startsWith(where.idempotencyKey.startsWith),
            );
            if (orderBy?.createdAt === 'desc') {
              hits.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
            }
            const row = hits[0];
            return row ? { id: row.id, message: row.message } : null;
          },
        ),
        create: jest.fn(async ({ data }: { data: any }) => {
          const row = { id: `new${rows.length}`, targets: [], campaignId: null, ...data };
          rows.push(row);
          return { id: row.id, message: row.message };
        }),
      },
    };
    // Serializa as transações como a trava advisory faz no Postgres.
    let chain: Promise<unknown> = Promise.resolve();
    const prisma = {
      affiliateLink: {
        findFirst: jest.fn().mockResolvedValue({ product: { status: 'APPROVED' } }),
      },
      $transaction: jest.fn((fn: (t: typeof tx) => Promise<unknown>) => {
        const run = chain.then(() => fn(tx));
        chain = run.catch(() => undefined);
        return run;
      }),
    };
    const planAccess = { assertUserActive: jest.fn().mockResolvedValue(undefined) };
    const dispatchQueue = { enqueue: jest.fn() };
    const service = new SalesPostsService(
      prisma as never,
      planAccess as never,
      undefined as never,
      undefined as never,
      dispatchQueue as never,
      undefined as never,
      undefined as never,
      undefined as never,
    );
    return { prisma, tx, rows, service, dispatchQueue };
  }
  const row = (over: Partial<Row>): Row => ({
    id: 'x',
    message: 'm',
    userId: 'u1',
    affiliateLinkId: 'l1',
    status: 'DRAFT',
    campaignId: null,
    targets: [],
    idempotencyKey: null,
    ...over,
  });
  const call = (service: SalesPostsService) =>
    service.createChatDraft('u1', { message: 'm', affiliateLinkId: 'l1' });

  it('grava DRAFT sem alvos, sob a trava do usuário, com chave do chat; nada é enfileirado', async () => {
    const { prisma, tx, service, dispatchQueue } = build();
    await call(service);
    expect(prisma.affiliateLink.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'l1', userId: 'u1' } }),
    );
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    const data = tx.salesPost.create.mock.calls[0][0].data;
    expect(data).toMatchObject({ userId: 'u1', status: 'DRAFT', affiliateLinkId: 'l1' });
    expect(data.idempotencyKey).toMatch(/^chat-draft:l1:/);
    expect(data.targets).toBeUndefined();
    expect(data.scheduledAt).toBeUndefined();
    expect(dispatchQueue.enqueue).not.toHaveBeenCalled();
  });

  it('com dois DRAFTs do chat elegíveis (legado), devolve o mais recente', async () => {
    const { service } = build([
      row({ id: 'velho', idempotencyKey: 'chat-draft:l1', createdAt: new Date('2026-01-01') }),
      row({ id: 'novo', idempotencyKey: 'chat-draft:l1:a', createdAt: new Date('2026-02-01') }),
      row({ id: 'meio', idempotencyKey: 'chat-draft:l1:b', createdAt: new Date('2026-01-15') }),
    ]);
    expect(await call(service)).toMatchObject({ id: 'novo', created: false });
  });

  it('repetir devolve o DRAFT aberto do chat, sem criar outro (inclui chave exata antiga)', async () => {
    const { tx, service } = build([
      row({ id: 'old', message: 'x', idempotencyKey: 'chat-draft:l1' }),
    ]);
    expect(await call(service)).toEqual({ id: 'old', message: 'x', created: false });
    expect(tx.salesPost.create).not.toHaveBeenCalled();
  });

  it('DRAFT de composer (com alvos) e de campanha do mesmo link não são devolvidos: o chat cria o seu', async () => {
    const { rows, service } = build([
      row({ id: 'composer', targets: [{}], idempotencyKey: 'chat-draft:l1' }),
      row({ id: 'camp', campaignId: 'c1', idempotencyKey: 'chat-draft:l1:z' }),
      row({ id: 'semchave' }),
    ]);
    const out = await call(service);
    expect(out.created).toBe(true);
    expect(['composer', 'camp', 'semchave']).not.toContain(out.id);
    expect(rows).toHaveLength(4);
  });

  it('chave antiga presa a post fora de DRAFT: cria novo sem P2002 e a repetição o reaproveita', async () => {
    const { rows, service } = build([
      row({ id: 'sent', status: 'SENT', idempotencyKey: 'chat-draft:l1' }),
    ]);
    const first = await call(service);
    expect(first.created).toBe(true);
    expect(await call(service)).toEqual({ ...first, created: false });
    expect(rows).toHaveLength(2);
  });

  it('corrida concorrente com chave presa: duas chamadas geram um único rascunho', async () => {
    const { rows, service } = build([
      row({ id: 'sent', status: 'SENT', idempotencyKey: 'chat-draft:l1' }),
    ]);
    const [a, b] = await Promise.all([call(service), call(service)]);
    expect([a.created, b.created].sort()).toEqual([false, true]);
    expect(a.id).toBe(b.id);
    expect(rows.filter((r) => r.status === 'DRAFT')).toHaveLength(1);
  });

  it('erro do banco sobe', async () => {
    const { tx, service } = build();
    tx.salesPost.create.mockRejectedValueOnce(new Error('db fora'));
    await expect(call(service)).rejects.toThrow('db fora');
  });

  it('link de outro usuário: 404 e nada é gravado', async () => {
    const { prisma, tx, service } = build();
    prisma.affiliateLink.findFirst.mockResolvedValue(null);
    await expect(call(service)).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.salesPost.create).not.toHaveBeenCalled();
  });
});
