import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../../generated/prisma/client';
import { PrismaService } from '../shared/prisma/prisma.service';
import { generateReferralCode } from './referral-code.util';

const MAX_CODE_ATTEMPTS = 5;

function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string })?.code === 'P2002';
}

@Injectable()
export class ReferralsService {
  private readonly logger = new Logger(ReferralsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  async getOrCreateCode(userId: string) {
    const existing = await this.prisma.referralCode.findUnique({ where: { userId } });
    if (existing) {
      return existing;
    }
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      try {
        return await this.prisma.referralCode.create({
          data: { userId, code: generateReferralCode() },
        });
      } catch (error) {
        if (!isUniqueViolation(error)) {
          throw error;
        }
        // Colisão de código (tenta outro) ou criação paralela do mesmo usuário.
        const created = await this.prisma.referralCode.findUnique({ where: { userId } });
        if (created) {
          return created;
        }
      }
    }
    throw new Error('Não foi possível gerar um código de indicação único');
  }

  async getMine(userId: string) {
    const referral = await this.getOrCreateCode(userId);
    const [signups, conversions] = await Promise.all([
      this.prisma.referralSignup.count({ where: { referralCodeId: referral.id } }),
      this.prisma.referralConversion.count({ where: { referralCodeId: referral.id } }),
    ]);
    const frontendUrl = this.config.get<string>('FRONTEND_URL') ?? 'http://localhost:3000';
    return {
      code: referral.code,
      link: `${frontendUrl}/register?ref=${referral.code}`,
      signups,
      conversions,
    };
  }

  // Corpo idêntico para inexistente e inativo (sem enumeração).
  async validate(code: string): Promise<{ valid: boolean }> {
    const found = await this.prisma.referralCode.findUnique({
      where: { code },
      select: { active: true },
    });
    return { valid: found?.active === true };
  }

  // Única fonte do desconto (usada pelo checkout). Só a primeira compra de quem
  // tem ReferralSignup; o percentual vem do env, nunca do cliente.
  async referralDiscountFor(
    userId: string,
    plan: { priceInCents: number },
  ): Promise<{ discountCents: number; finalCents: number }> {
    const none = { discountCents: 0, finalCents: plan.priceInCents };
    const signup = await this.prisma.referralSignup.findUnique({
      where: { referredUserId: userId },
      select: { id: true },
    });
    if (!signup) {
      return none;
    }
    const [conversion, paid] = await Promise.all([
      this.prisma.referralConversion.findUnique({
        where: { referredUserId: userId },
        select: { id: true },
      }),
      this.prisma.payment.findFirst({
        // Só pagamento de plano: comprar pacote de posts não gasta o desconto da primeira assinatura.
        where: { userId, status: 'CONFIRMED', kind: 'PLAN' },
        select: { id: true },
      }),
    ]);
    if (conversion || paid) {
      return none;
    }
    const percent = this.config.get<number>('REFERRAL_DISCOUNT_PERCENT') ?? 10;
    const discountCents = Math.floor((plan.priceInCents * percent) / 100);
    return { discountCents, finalCents: plan.priceInCents - discountCents };
  }

  /**
   * Valores (em centavos) que o webhook de pagamento aceita como pago para este plano:
   * o preço cheio e, se o usuário foi indicado, o preço com desconto de indicação.
   * Diferente de `referralDiscountFor`, não depende de o desconto já ter sido
   * consumido: dois checkouts abertos antes do primeiro pagamento cobram 90 e ambos
   * são legítimos (o reuso é auditado em `recordConversion`).
   */
  async acceptedPaidCents(
    userId: string,
    plan: { priceInCents: number },
    // Dentro de uma `$transaction` passe o `tx`: ler pelo `this.prisma` pegaria uma
    // segunda conexão do pool enquanto a transação segura a primeira.
    db: Pick<Prisma.TransactionClient, 'referralSignup'> = this.prisma,
  ): Promise<number[]> {
    const signup = await db.referralSignup.findUnique({
      where: { referredUserId: userId },
      select: { id: true },
    });
    if (!signup) {
      return [plan.priceInCents];
    }
    const percent = this.config.get<number>('REFERRAL_DISCOUNT_PERCENT') ?? 10;
    const discountCents = Math.floor((plan.priceInCents * percent) / 100);
    return [plan.priceInCents, plan.priceInCents - discountCents];
  }

  // Idempotente: unique em paymentId e em referredUserId (um desconto por indicado).
  // Não depende da checagem de WebhookEvent, que é gravada depois.
  async recordConversion(input: {
    userId: string;
    paymentId: string;
    planId: string;
    planPriceInCents: number;
    paidCents: number;
  }) {
    const signup = await this.prisma.referralSignup.findUnique({
      where: { referredUserId: input.userId },
      select: { referralCodeId: true },
    });
    // Pago abaixo do preço = houve desconto. Sem signup, ou com conversão de OUTRO
    // pagamento, é reuso do desconto: o pagamento já foi aceito (o plano ativa),
    // então só auditamos e não criamos conversão.
    if (input.paidCents < input.planPriceInCents) {
      const existing = signup
        ? await this.prisma.referralConversion.findUnique({
            where: { referredUserId: input.userId },
            select: { paymentId: true },
          })
        : null;
      if (!signup || (existing && existing.paymentId !== input.paymentId)) {
        await this.auditDiscountReused(input);
        return;
      }
    }
    if (!signup) {
      return;
    }
    try {
      await this.prisma.referralConversion.upsert({
        where: { paymentId: input.paymentId },
        update: {},
        create: {
          paymentId: input.paymentId,
          referredUserId: input.userId,
          referralCodeId: signup.referralCodeId,
          planId: input.planId,
          amountCents: input.paidCents,
          // Desconto = preço do plano - valor realmente pago (nunca valor do cliente).
          discountCents: Math.max(0, input.planPriceInCents - input.paidCents),
        },
      });
    } catch (error) {
      // Corrida ou segundo pagamento do mesmo indicado: a conversão já existe.
      if (!isUniqueViolation(error)) {
        throw error;
      }
      // Perdedor da corrida com desconto (outro paymentId): audita; mesmo paymentId é webhook repetido.
      if (input.paidCents < input.planPriceInCents) {
        const winner = await this.prisma.referralConversion.findUnique({
          where: { referredUserId: input.userId },
          select: { paymentId: true },
        });
        if (winner && winner.paymentId !== input.paymentId) {
          await this.auditDiscountReused(input);
        }
      }
    }
  }

  private async auditDiscountReused(input: {
    userId: string;
    paymentId: string;
    planPriceInCents: number;
    paidCents: number;
  }) {
    this.logger.warn(
      `Desconto de indicação reutilizado: user=${input.userId} payment=${input.paymentId} ` +
        `pago=${input.paidCents} plano=${input.planPriceInCents}`,
    );
    await this.prisma.auditLog.create({
      data: {
        action: 'REFERRAL_DISCOUNT_REUSED',
        entity: 'Payment',
        entityId: input.paymentId,
        userId: input.userId,
      },
    });
  }
}
