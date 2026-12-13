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
  function build(prior: { id: string; message: string; status: string } | null) {
    const prisma = {
      affiliateLink: {
        findFirst: jest.fn().mockResolvedValue({ product: { status: 'APPROVED' } }),
      },
      salesPost: {
        findFirst: jest.fn().mockResolvedValue(prior),
        create: jest.fn().mockResolvedValue({ id: POST, message: 'm' }),
      },
    };
    const planAccess = { assertUserActive: jest.fn().mockResolvedValue(undefined) };
    const service = new SalesPostsService(
      prisma as never,
      planAccess as never,
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
    );
    return { prisma, service };
  }

  it('grava DRAFT sem alvos, com a chave de idempotência', async () => {
    const { prisma, service } = build(null);
    await service.createChatDraft('u1', { message: 'm', affiliateLinkId: 'l1' });
    expect(prisma.affiliateLink.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'l1', userId: 'u1' } }),
    );
    const data = prisma.salesPost.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      userId: 'u1',
      status: 'DRAFT',
      affiliateLinkId: 'l1',
      idempotencyKey: 'chat-draft:l1',
    });
    expect(data.targets).toBeUndefined();
  });

  it('repetir devolve o rascunho aberto; anterior já enviado gera novo sem chave', async () => {
    const open = build({ id: 'old', message: 'x', status: 'DRAFT' });
    expect(
      await open.service.createChatDraft('u1', { message: 'm', affiliateLinkId: 'l1' }),
    ).toEqual({ id: 'old', message: 'x', created: false });
    expect(open.prisma.salesPost.create).not.toHaveBeenCalled();

    const sent = build({ id: 'old', message: 'x', status: 'SENT' });
    await sent.service.createChatDraft('u1', { message: 'm', affiliateLinkId: 'l1' });
    expect(sent.prisma.salesPost.create.mock.calls[0][0].data.idempotencyKey).toBeNull();
  });

  it('link de outro usuário: 404 e nada é gravado', async () => {
    const { prisma, service } = build(null);
    prisma.affiliateLink.findFirst.mockResolvedValue(null);
    await expect(
      service.createChatDraft('u1', { message: 'm', affiliateLinkId: 'l1' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.salesPost.create).not.toHaveBeenCalled();
  });
});
