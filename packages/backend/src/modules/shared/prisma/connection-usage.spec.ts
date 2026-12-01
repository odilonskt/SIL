import { ConflictException } from '@nestjs/common';
import { assertConnectionNotInUse, promoteCampaignPrimary } from './connection-usage';

describe('assertConnectionNotInUse (#70)', () => {
  const build = (scheduledTargets = 0, activeCampaigns = 0, activeMonitors = 0) => ({
    salesPostTarget: { count: jest.fn().mockResolvedValue(scheduledTargets) },
    campaign: { count: jest.fn().mockResolvedValue(activeCampaigns) },
    offerMonitor: { count: jest.fn().mockResolvedValue(activeMonitors) },
  });
  const run = (prisma: ReturnType<typeof build>) =>
    assertConnectionNotInUse(prisma as never, 'user-1', 'c1');

  it('passa quando não há envio agendado nem campanha ativa', async () => {
    await expect(run(build())).resolves.toBeUndefined();
  });

  it('devolve 409 com publicação agendada para o canal', async () => {
    await expect(run(build(2, 0))).rejects.toBeInstanceOf(ConflictException);
  });

  it('devolve 409 com campanha ativa no canal', async () => {
    await expect(run(build(0, 1))).rejects.toBeInstanceOf(ConflictException);
  });

  it('devolve 409 com monitor de ofertas ativo usando o canal como destino', async () => {
    await expect(run(build(0, 0, 1))).rejects.toBeInstanceOf(ConflictException);
  });

  it('conta só o que é do usuário e só agendado/ativo (rascunho, pausada e enviado não bloqueiam)', async () => {
    const prisma = build();

    await run(prisma);

    expect(prisma.salesPostTarget.count).toHaveBeenCalledWith({
      where: { connectionId: 'c1', status: 'SCHEDULED', salesPost: { userId: 'user-1' } },
    });
    expect(prisma.campaign.count).toHaveBeenCalledWith({
      where: { connectionId: 'c1', userId: 'user-1', status: 'ACTIVE' },
    });
    expect(prisma.offerMonitor.count).toHaveBeenCalledWith({
      where: { destinationConnectionId: 'c1', userId: 'user-1', status: 'ACTIVE' },
    });
  });
});

describe('promoteCampaignPrimary (#478)', () => {
  it('promove outro canal a principal das campanhas do usuário que têm mais canais', async () => {
    const tx = {
      campaign: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'camp-1', channels: [{ connectionId: 'b' }] },
          { id: 'camp-2', channels: [{ connectionId: 'c' }] },
        ]),
        update: jest.fn().mockResolvedValue({}),
      },
    };

    await promoteCampaignPrimary(tx as never, 'user-1', 'a');

    expect(tx.campaign.findMany).toHaveBeenCalledWith({
      where: {
        userId: 'user-1',
        connectionId: 'a',
        channels: { some: { connectionId: { not: 'a' } } },
      },
      select: {
        id: true,
        channels: {
          where: { connectionId: { not: 'a' } },
          select: { connectionId: true },
          take: 1,
        },
      },
    });
    expect(tx.campaign.update).toHaveBeenCalledWith({
      where: { id: 'camp-1' },
      data: { connectionId: 'b' },
    });
    expect(tx.campaign.update).toHaveBeenCalledWith({
      where: { id: 'camp-2' },
      data: { connectionId: 'c' },
    });
  });

  it('não mexe em nada quando a conexão é o único canal (a campanha segue sendo apagada)', async () => {
    const tx = { campaign: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn() } };

    await promoteCampaignPrimary(tx as never, 'user-1', 'a');

    expect(tx.campaign.update).not.toHaveBeenCalled();
  });
});
