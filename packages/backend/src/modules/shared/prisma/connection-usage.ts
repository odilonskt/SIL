import { ConflictException } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * Apagar um SocialConnection remove em cascata os alvos de post e as campanhas dele (#70). Com envio agendado ou
 * campanha ativa isso cancelaria publicações em silêncio, então a remoção é recusada com 409 até o usuário cancelar
 * ou pausar. Tudo escopado por `userId`: conexão de outro usuário tem contagem 0 e segue para o 404 do chamador.
 *
 * Não é atômico: um agendamento novo logo depois da checagem ainda passa (preservar o histórico exige mudar o
 * schema, que é outra etapa da #70).
 */
export async function assertConnectionNotInUse(
  prisma: Pick<PrismaService, 'salesPostTarget' | 'campaign'>,
  userId: string,
  connectionId: string,
): Promise<void> {
  const [scheduledTargets, activeCampaigns] = await Promise.all([
    prisma.salesPostTarget.count({
      where: { connectionId, status: 'SCHEDULED', salesPost: { userId } },
    }),
    prisma.campaign.count({ where: { connectionId, userId, status: 'ACTIVE' } }),
  ]);

  if (scheduledTargets > 0 || activeCampaigns > 0) {
    throw new ConflictException(
      'Este canal tem publicações agendadas ou campanhas ativas. Cancele ou pause antes de removê-lo.',
    );
  }
}
