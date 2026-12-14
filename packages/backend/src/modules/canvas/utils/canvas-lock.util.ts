import { Prisma } from '../../../../generated/prisma/client';

export type CanvasLockClient = Pick<Prisma.TransactionClient, '$executeRaw'>;

/**
 * Trava por usuário (vale até o fim da transação) que serializa as escritas que ligam artes e uploads:
 * criar, duplicar e atualizar uma arte (que confere a posse dos uploads) e apagar um upload (que confere se
 * está em uso). Sem ela, um DELETE de upload e um PATCH de arte intercalados deixam a arte com um `uploadId`
 * de imagem que não existe mais.
 *
 * A chave é a MESMA de PlanAccessService.assertCanCreateCanvasDesign (`canvas-design:<userId>`): criar e
 * duplicar já a tomam ali, então basta quem apaga upload e quem atualiza arte tomarem esta. Se mudar uma, mude a outra.
 */
export async function lockCanvasUserData(db: CanvasLockClient, userId: string): Promise<void> {
  await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`canvas-design:${userId}`}::text, 0))`;
}
