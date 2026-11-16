import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Cliente (ou transação) que o saldo de pacotes usa. */
export type PublicationPackDb = Pick<PrismaService, 'publicationPackCredit'>;

/** `months12`: o pacote vale 12 meses; `endOfMonth`: vence no último instante do mês (UTC) da compra. */
export type PackValidity = 'months12' | 'endOfMonth';

const MAX_CONSUME_ATTEMPTS = 3;

export function packExpiry(now: Date, validity: PackValidity): Date {
  if (validity === 'endOfMonth') {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) - 1);
  }
  return new Date(
    Date.UTC(
      now.getUTCFullYear() + 1,
      now.getUTCMonth(),
      now.getUTCDate(),
      now.getUTCHours(),
      now.getUTCMinutes(),
      now.getUTCSeconds(),
    ),
  );
}

/**
 * Credita um pacote. Idempotente por `paymentId`: o mesmo pagamento (webhook repetido) não credita duas vezes. Quem
 * chama garante que o pagamento está confirmado; esta função não decide isso.
 */
export async function grantPublicationPack(
  db: PublicationPackDb,
  params: {
    userId: string;
    quantity: number;
    paymentId?: string;
    validity: PackValidity;
    now?: Date;
  },
): Promise<{ granted: boolean }> {
  const now = params.now ?? new Date();
  if (!Number.isInteger(params.quantity) || params.quantity <= 0) {
    throw new RangeError('A quantidade do pacote deve ser um inteiro positivo');
  }
  try {
    await db.publicationPackCredit.create({
      data: {
        userId: params.userId,
        quantity: params.quantity,
        remaining: params.quantity,
        expiresAt: packExpiry(now, params.validity),
        paymentId: params.paymentId ?? null,
      },
    });
    return { granted: true };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return { granted: false };
    }
    throw error;
  }
}

/**
 * Consome 1 publicação do pacote que vence primeiro. Compare-and-set (`updateMany` com `remaining > 0`): duas
 * publicações ao mesmo tempo nunca gastam a mesma unidade nem deixam o saldo negativo. `false` = sem saldo válido.
 */
export async function consumePublicationPack(
  db: PublicationPackDb,
  userId: string,
  now: Date = new Date(),
): Promise<boolean> {
  for (let attempt = 0; attempt < MAX_CONSUME_ATTEMPTS; attempt += 1) {
    const credit = await db.publicationPackCredit.findFirst({
      where: { userId, remaining: { gt: 0 }, expiresAt: { gt: now } },
      orderBy: { expiresAt: 'asc' },
      select: { id: true },
    });
    if (!credit) {
      return false;
    }
    const { count } = await db.publicationPackCredit.updateMany({
      where: { id: credit.id, userId, remaining: { gt: 0 }, expiresAt: { gt: now } },
      data: { remaining: { decrement: 1 } },
    });
    if (count === 1) {
      return true;
    }
  }
  return false;
}

/** Saldo de publicações extras ainda válidas do usuário. */
export async function getPublicationPackBalance(
  db: PublicationPackDb,
  userId: string,
  now: Date = new Date(),
): Promise<number> {
  const result = await db.publicationPackCredit.aggregate({
    where: { userId, remaining: { gt: 0 }, expiresAt: { gt: now } },
    _sum: { remaining: true },
  });
  return result._sum.remaining ?? 0;
}

/** Zera o saldo do pacote de um pagamento (estorno ou disputa). Sem pacote para o pagamento, não faz nada. */
export async function revokePublicationPack(
  db: PublicationPackDb,
  paymentId: string,
): Promise<{ revoked: boolean }> {
  const { count } = await db.publicationPackCredit.updateMany({
    where: { paymentId, remaining: { gt: 0 } },
    data: { remaining: 0 },
  });
  return { revoked: count > 0 };
}
