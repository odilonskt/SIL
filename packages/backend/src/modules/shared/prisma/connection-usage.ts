import { ConflictException } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * Apagar um SocialConnection remove em cascata os alvos de post, as campanhas e os monitores de ofertas dele (#70).
 * Com envio agendado, campanha ativa ou monitor ativo isso cancelaria publicações em silêncio, então a remoção é
 * recusada com 409 até o usuário cancelar ou pausar. Tudo escopado por `userId`: conexão de outro usuário tem contagem 0 e segue para o 404 do chamador.
 *
 * Não é atômico: um agendamento novo logo depois da checagem ainda passa (preservar o histórico exige mudar o
 * schema, que é outra etapa da #70).
 */
export async function assertConnectionNotInUse(
  prisma: Pick<PrismaService, 'salesPostTarget' | 'campaign' | 'offerMonitor'>,
  userId: string,
  connectionId: string,
): Promise<void> {
  const [scheduledTargets, activeCampaigns, activeMonitors] = await Promise.all([
    prisma.salesPostTarget.count({
      where: { connectionId, status: 'SCHEDULED', salesPost: { userId } },
    }),
    prisma.campaign.count({ where: { connectionId, userId, status: 'ACTIVE' } }),
    prisma.offerMonitor.count({
      where: { destinationConnectionId: connectionId, userId, status: 'ACTIVE' },
    }),
  ]);

  if (scheduledTargets > 0 || activeCampaigns > 0 || activeMonitors > 0) {
    throw new ConflictException(
      'Este canal tem publicações agendadas, campanhas ou monitores de ofertas ativos. Cancele ou pause antes de removê-lo.',
    );
  }
}

/**
 * Campanha multicanal (#478): `Campaign.connectionId` é o canal principal e apaga a campanha em cascata. Antes de
 * remover a conexão, outro canal da campanha vira o principal; quem só tem esse canal segue sendo apagada.
 * Escopado por `userId`.
 */
export async function promoteCampaignPrimary(
  tx: Pick<PrismaService, 'campaign'>,
  userId: string,
  connectionId: string,
): Promise<void> {
  const campaigns = await tx.campaign.findMany({
    where: { userId, connectionId, channels: { some: { connectionId: { not: connectionId } } } },
    select: {
      id: true,
      channels: {
        where: { connectionId: { not: connectionId } },
        select: { connectionId: true },
        take: 1,
      },
    },
  });
  for (const campaign of campaigns) {
    await tx.campaign.update({
      where: { id: campaign.id },
      data: { connectionId: campaign.channels[0].connectionId },
    });
  }
}
