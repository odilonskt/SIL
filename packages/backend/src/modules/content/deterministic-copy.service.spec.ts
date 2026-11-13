import { NotFoundException } from '@nestjs/common';
import { SocialPlatform } from '../../../generated/prisma/client';
import { DeterministicCopyService } from './deterministic-copy.service';

const LINK_ID = '69177134-c7b7-40f7-94be-0f867623a68d';
const CONNECTION_ID = '0f506be1-366c-474a-a758-35e5b3c6fe38';

const FACTS = {
  product: { name: 'Fone Bluetooth XYZ', description: 'd', price: 99.9, originalPrice: 149.9 },
  coupon: null,
  link: 'https://sil.example/r/abc123',
  marketplace: 'AMAZON',
};

function build() {
  const preview = {
    resolvePlatform: jest.fn().mockResolvedValue(SocialPlatform.TELEGRAM),
    resolveFacts: jest.fn().mockResolvedValue(FACTS),
  };
  const signatures = { resolveForTarget: jest.fn().mockResolvedValue('') };
  const service = new DeterministicCopyService(preview as never, signatures as never);
  return { preview, signatures, service };
}

describe('DeterministicCopyService', () => {
  it('usa sempre o userId autenticado nas três buscas (nada de dono vindo do cliente)', async () => {
    const { preview, signatures, service } = build();

    await service.compose('u1', { affiliateLinkId: LINK_ID, platform: SocialPlatform.TELEGRAM });

    expect(preview.resolvePlatform).toHaveBeenCalledWith('u1', expect.anything());
    expect(preview.resolveFacts).toHaveBeenCalledWith('u1', LINK_ID);
    expect(signatures.resolveForTarget).toHaveBeenCalledWith('u1', {
      connectionId: undefined,
      platform: SocialPlatform.TELEGRAM,
    });
  });

  it('com conexão, a assinatura é buscada pela conexão e pela plataforma dela', async () => {
    const { preview, signatures, service } = build();
    preview.resolvePlatform.mockResolvedValue(SocialPlatform.DISCORD);

    await service.compose('u1', { affiliateLinkId: LINK_ID, connectionId: CONNECTION_ID });

    expect(signatures.resolveForTarget).toHaveBeenCalledWith('u1', {
      connectionId: CONNECTION_ID,
      platform: SocialPlatform.DISCORD,
    });
  });

  it('monta o texto com os fatos do banco e acrescenta a assinatura do canal', async () => {
    const { signatures, service } = build();
    signatures.resolveForTarget.mockResolvedValue('Siga @canal');

    const r = await service.compose('u1', {
      affiliateLinkId: LINK_ID,
      platform: SocialPlatform.TELEGRAM,
    });

    expect(r.layout).toBe('oferta');
    expect(r.text).toContain('Fone Bluetooth XYZ');
    expect(r.text).toContain(FACTS.link);
    expect(r.text.endsWith('\n\nSiga @canal')).toBe(true);
  });

  it('cupom válido do link vira o layout de cupom', async () => {
    const { preview, service } = build();
    preview.resolveFacts.mockResolvedValue({
      ...FACTS,
      coupon: {
        code: 'BEMVINDO10',
        kind: 'PERCENT',
        value: 10,
        expiresAt: new Date('2026-12-31T12:00:00Z'),
      },
    });

    const r = await service.compose('u1', {
      affiliateLinkId: LINK_ID,
      platform: SocialPlatform.TELEGRAM,
    });

    expect(r.layout).toBe('cupom');
    expect(r.text).toContain('BEMVINDO10');
  });

  it('mesmo link, mesmo texto em chamadas repetidas', async () => {
    const { service } = build();
    const dto = { affiliateLinkId: LINK_ID, platform: SocialPlatform.TELEGRAM };

    expect(await service.compose('u1', dto)).toEqual(await service.compose('u1', dto));
  });

  it('conexão de outro usuário: erro da resolução e nada mais é buscado', async () => {
    const { preview, signatures, service } = build();
    preview.resolvePlatform.mockRejectedValue(new NotFoundException('Conexão não encontrada'));

    await expect(
      service.compose('u1', { affiliateLinkId: LINK_ID, connectionId: CONNECTION_ID }),
    ).rejects.toThrow(NotFoundException);

    expect(preview.resolveFacts).not.toHaveBeenCalled();
    expect(signatures.resolveForTarget).not.toHaveBeenCalled();
  });

  it('link de outro usuário (não encontrado): propaga o erro e não busca assinatura', async () => {
    const { preview, signatures, service } = build();
    preview.resolveFacts.mockRejectedValue(
      new NotFoundException('Link de afiliado não encontrado'),
    );

    await expect(
      service.compose('u1', { affiliateLinkId: LINK_ID, platform: SocialPlatform.TELEGRAM }),
    ).rejects.toThrow('Link de afiliado não encontrado');

    expect(signatures.resolveForTarget).not.toHaveBeenCalled();
  });
});
