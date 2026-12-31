import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../shared/prisma/prisma.service';
import { ChannelSignatureService } from './channel-signature.service';
import { PublicationMessageService } from './publication-message.service';
import { ContentPreviewService } from './content-preview.service';
import { ContentTemplatesService } from './content-templates.service';

describe('ContentPreviewService', () => {
  let service: ContentPreviewService;
  let prisma: {
    socialConnection: { findFirst: jest.Mock };
    affiliateLink: { findFirst: jest.Mock };
    coupon: { findFirst: jest.Mock };
  };
  let templates: { getOwnedForUse: jest.Mock };
  let signatures: { resolveForTarget: jest.Mock };

  beforeEach(() => {
    prisma = {
      socialConnection: { findFirst: jest.fn() },
      affiliateLink: { findFirst: jest.fn() },
      coupon: { findFirst: jest.fn() },
    };
    templates = { getOwnedForUse: jest.fn() };
    signatures = { resolveForTarget: jest.fn().mockResolvedValue('') };

    service = new ContentPreviewService(
      prisma as unknown as PrismaService,
      templates as unknown as ContentTemplatesService,
      new PublicationMessageService(signatures as unknown as ChannelSignatureService),
    );
  });

  it('template de outro usuário (ou inexistente): propaga o 404 do ContentTemplatesService, nem chega a renderizar', async () => {
    templates.getOwnedForUse.mockRejectedValue(new NotFoundException('Template não encontrado'));

    await expect(
      service.preview('user-1', { templateId: 'outro-usuario', platform: 'TELEGRAM' } as never),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('sem affiliateLinkId usa o produto de exemplo, sem erro', async () => {
    templates.getOwnedForUse.mockResolvedValue({ id: 't1', body: '{nome} {link}' });

    const result = await service.preview('user-1', {
      templateId: 't1',
      platform: 'TELEGRAM',
    } as never);

    expect(result.text).toContain('Produto de exemplo');
    expect(result.text).toContain('https://exemplo.com');
    expect(prisma.affiliateLink.findFirst).not.toHaveBeenCalled();
  });

  it('texto dentro do limite: warnings vazio e charCount correto', async () => {
    templates.getOwnedForUse.mockResolvedValue({ id: 't1', body: '{nome} {link}' });

    const result = await service.preview('user-1', {
      templateId: 't1',
      platform: 'TELEGRAM',
    } as never);

    expect(result.warnings).toEqual([]);
    expect(result.charCount).toBe(result.text.length);
  });

  it('texto acima do limite do canal: o corpo é encurtado, o link e o aviso ficam e um aviso explica (BR-PUB-011)', async () => {
    const longName = 'P'.repeat(400);
    templates.getOwnedForUse.mockResolvedValue({ id: 't1', body: '{nome} {link}' });
    prisma.affiliateLink.findFirst.mockResolvedValue({
      id: 'l1',
      generatedUrl: 'https://loja.example/aff/l1',
      marketplace: 'AMAZON',
      coupon: null,
      product: { name: longName, description: 'd', price: null, originalPrice: null },
    });

    const result = await service.preview('user-1', {
      templateId: 't1',
      affiliateLinkId: 'link-1',
      platform: 'X', // limite 280
    } as never);

    expect(result.text.length).toBeLessThanOrEqual(280);
    expect(result.charCount).toBe(result.text.length);
    expect(result.text).toContain('https://loja.example/aff/l1');
    expect(result.text.endsWith('(link de afiliado)')).toBe(true);
    expect(result.warnings.some((w) => w.includes('encurtado'))).toBe(true);
  });

  it('link, aviso e assinatura que não cabem no canal: texto sem corte e aviso de que excede o limite', async () => {
    templates.getOwnedForUse.mockResolvedValue({ id: 't1', body: '{nome} {link}' });
    signatures.resolveForTarget.mockResolvedValue('assinatura enorme '.repeat(30));

    const result = await service.preview('user-1', {
      templateId: 't1',
      platform: 'X', // limite 280
    } as never);

    expect(result.text.length).toBeGreaterThan(280);
    expect(result.warnings.some((w) => w.includes('excede o limite'))).toBe(true);
  });

  it('a prévia traz o aviso de afiliado e a assinatura depois dele, na ordem em que o envio monta', async () => {
    templates.getOwnedForUse.mockResolvedValue({ id: 't1', body: '{nome} {link}' });
    signatures.resolveForTarget.mockResolvedValue('Siga @minhaloja');

    const result = await service.preview('user-1', {
      templateId: 't1',
      platform: 'DISCORD',
    } as never);

    expect(result.text.endsWith('\n\n(link de afiliado)\n\nSiga @minhaloja')).toBe(true);
  });

  it('produto real do usuário (affiliateLinkId) escopado por userId: 404 se não pertence a ele', async () => {
    templates.getOwnedForUse.mockResolvedValue({ id: 't1', body: '{nome} {link}' });
    prisma.affiliateLink.findFirst.mockResolvedValue(null);

    await expect(
      service.preview('user-1', {
        templateId: 't1',
        affiliateLinkId: 'link-de-outro-usuario',
        platform: 'TELEGRAM',
      } as never),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.affiliateLink.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'link-de-outro-usuario', userId: 'user-1' } }),
    );
  });

  it('cupom do link só entra se ainda for vendável (removido ou despublicado fica fora)', async () => {
    templates.getOwnedForUse.mockResolvedValue({ id: 't1', body: '{nome} {link}\n{cupom}' });
    prisma.affiliateLink.findFirst.mockResolvedValue({
      couponId: 'c1',
      generatedUrl: 'https://awin1.com/x',
      marketplace: 'AWIN_OUTRAS',
      product: { name: 'Produto', description: '', price: 10 },
    });
    prisma.coupon.findFirst.mockResolvedValue(null);

    const facts = await service.resolveFacts('user-1', 'link-1');

    expect(facts.coupon).toBeNull();
    expect(prisma.coupon.findFirst.mock.calls[0][0].where).toMatchObject({
      id: 'c1',
      removedAt: null,
    });
  });

  it('conexão informada escopada por userId: 404 se não pertence a ele', async () => {
    templates.getOwnedForUse.mockResolvedValue({ id: 't1', body: '{nome} {link}' });
    prisma.socialConnection.findFirst.mockResolvedValue(null);

    await expect(
      service.preview('user-1', {
        templateId: 't1',
        connectionId: 'conn-de-outro-usuario',
      } as never),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('nunca aceita preço/desconto vindos do cliente — buildTemplateFacts só usa o produto resolvido no servidor', async () => {
    templates.getOwnedForUse.mockResolvedValue({ id: 't1', body: '{preco}' });
    prisma.affiliateLink.findFirst.mockResolvedValue({
      id: 'l1',
      generatedUrl: 'https://loja.example/aff/l1',
      marketplace: 'AMAZON',
      coupon: null,
      product: { name: 'P', description: 'd', price: 50, originalPrice: null },
    });

    // "preco" forjado no DTO não é um campo do DTO (seria rejeitado pelo
    // ValidationPipe global, forbidNonWhitelisted); aqui provamos que mesmo
    // que chegasse até o service, ele é ignorado — só o preço do AffiliateLink é usado.
    const dto = {
      templateId: 't1',
      affiliateLinkId: 'link-1',
      platform: 'TELEGRAM',
      preco: '0,01',
    };
    const result = await service.preview('user-1', dto as never);

    expect(result.text).toContain('50');
    expect(result.text).not.toContain('0,01');
  });

  it('XSS/injeção: valor de produto com <script> e @everyone passa intacto (sem escape) — publisher escapa depois', async () => {
    templates.getOwnedForUse.mockResolvedValue({ id: 't1', body: '{nome}' });
    prisma.affiliateLink.findFirst.mockResolvedValue({
      id: 'l1',
      generatedUrl: 'https://loja.example/aff/l1',
      marketplace: 'AMAZON',
      coupon: null,
      product: {
        name: '<script>alert(1)</script> @everyone',
        description: 'd',
        price: null,
        originalPrice: null,
      },
    });

    const result = await service.preview('user-1', {
      templateId: 't1',
      affiliateLinkId: 'link-1',
      platform: 'DISCORD',
    } as never);

    // A prévia mostra o texto puro que SERIA publicado — o escape de canal
    // (#72) acontece no publisher, não aqui (ver render-template.spec.ts).
    expect(result.text.startsWith('<script>alert(1)</script> @everyone')).toBe(true);
  });

  it('assinatura resolvida é anexada ao final do texto', async () => {
    templates.getOwnedForUse.mockResolvedValue({ id: 't1', body: '{nome} {link}' });
    signatures.resolveForTarget.mockResolvedValue('Siga @minhaloja');

    const result = await service.preview('user-1', {
      templateId: 't1',
      platform: 'TELEGRAM',
    } as never);

    expect(result.text).toContain('Siga @minhaloja');
  });
});
