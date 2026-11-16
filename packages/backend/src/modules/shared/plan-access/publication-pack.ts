import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Cliente (ou transação) que o saldo de pacotes usa. */
export type PublicationPackDb = Pick<PrismaService, 'publicationPackCredit'>;

/** Validade contada a partir da compra: `months1` = 1 mês, `months12` = 12 meses (UTC). */
export type PackValidity = 'months1' | 'months12';

const MAX_CONSUME_ATTEMPTS = 3;

export function packExpiry(now: Date, validity: PackValidity): Date {
  if (validity === 'months1') {
    // Mesmo dia e hora do mês seguinte; mês mais curto trava no último dia (31/01 -> 28 ou 29/02).
    const lastDayOfNextMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 0),
    ).getUTCDate();
    return new Date(
      Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth() + 1,
        Math.min(now.getUTCDate(), lastDayOfNextMonth),
        now.getUTCHours(),
        now.getUTCMinutes(),
        now.getUTCSeconds(),
        now.getUTCMilliseconds(),
      ),
    );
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

/**
 * Zera o saldo restante do pacote de um pagamento (estorno ou disputa) e GUARDA quanto foi zerado em
 * `revokedQuantity`, para a disputa ganha devolver só isso. O que o usuário já publicou não volta. Compare-and-set no
 * `remaining` lido: uma publicação concorrente nunca faz o valor guardado divergir do que foi zerado.
 */
export async function revokePublicationPack(
  db: PublicationPackDb,
  paymentId: string,
): Promise<{ revoked: boolean }> {
  for (let attempt = 0; attempt < MAX_CONSUME_ATTEMPTS; attempt += 1) {
    const credit = await db.publicationPackCredit.findFirst({
      where: { paymentId, remaining: { gt: 0 } },
      select: { id: true, remaining: true },
    });
    if (!credit) {
      return { revoked: false };
    }
    const { count } = await db.publicationPackCredit.updateMany({
      where: { id: credit.id, remaining: credit.remaining },
      data: { remaining: 0, revokedQuantity: { increment: credit.remaining } },
    });
    if (count === 1) {
      return { revoked: true };
    }
  }
  return { revoked: false };
}

/**
 * Disputa ganha: devolve só o saldo que a revogação guardou (`revokedQuantity`), uma vez. Sem saldo guardado (nunca
 * revogado, ou já restaurado) não faz nada, então reentrega do evento não devolve duas vezes.
 */
export async function restorePublicationPack(
  db: PublicationPackDb,
  paymentId: string,
): Promise<{ restored: number }> {
  for (let attempt = 0; attempt < MAX_CONSUME_ATTEMPTS; attempt += 1) {
    const credit = await db.publicationPackCredit.findFirst({
      where: { paymentId, revokedQuantity: { gt: 0 } },
      select: { id: true, revokedQuantity: true },
    });
    if (!credit) {
      return { restored: 0 };
    }
    const { count } = await db.publicationPackCredit.updateMany({
      where: { id: credit.id, revokedQuantity: credit.revokedQuantity },
      data: { remaining: { increment: credit.revokedQuantity }, revokedQuantity: 0 },
    });
    if (count === 1) {
      return { restored: credit.revokedQuantity };
    }
  }
  return { restored: 0 };
}
