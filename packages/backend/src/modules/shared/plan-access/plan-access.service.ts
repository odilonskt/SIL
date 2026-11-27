import { ForbiddenException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '../../../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';

interface SubscriptionValidity {
  status: string;
  expiresAt: Date | null;
}

function isSubscriptionValid(subscription: SubscriptionValidity | null): boolean {
  if (!subscription || subscription.status !== 'ACTIVE') {
    return false;
  }
  return !subscription.expiresAt || subscription.expiresAt > new Date();
}

function startOfCurrentMonth(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

@Injectable()
export class PlanAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Assina automaticamente o plano FREE pra uma conta recém-criada, pra ela
   * conseguir usar a plataforma sem precisar pagar antes de experimentar.
   * Não faz nada se o plano FREE não estiver cadastrado (ex.: seed não
   * rodado) — assinatura fica ausente, igual ao comportamento anterior.
   */
  async assignFreePlan(userId: string): Promise<void> {
    const freePlan = await this.prisma.plan.findFirst({
      where: { tier: 'FREE', isActive: true },
      select: { id: true },
    });
    if (!freePlan) {
      return;
    }

    await this.prisma.subscription.upsert({
      where: { userId },
      update: {},
      create: {
        userId,
        planId: freePlan.id,
        status: 'ACTIVE',
        startedAt: new Date(),
      },
    });
  }

  /**
   * Checagem compartilhada por qualquer fluxo que dispare uma automação
   * (campanhas, sales posts): conta desativada nunca pode disparar
   * publicações, mesmo com assinatura/plano em dia.
   */
  async assertUserActive(userId: string): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true },
    });

    if (!user?.isActive) {
      throw new ForbiddenException('Usuário inativo');
    }
  }

  async hasAutomationAccess(userId: string): Promise<boolean> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { automaticModeEnabled: true } },
      },
    });

    return isSubscriptionValid(subscription) && !!subscription?.plan.automaticModeEnabled;
  }

  /**
   * Serializa "contar a quota + criar o recurso" por usuário (#63). Sem isto,
   * N requisições paralelas leem a mesma contagem (abaixo do limite) e todas
   * criam, estourando o plano. Trava a linha de `User` (`FOR UPDATE`) dentro de
   * uma transação: a segunda chamada só conta depois que a primeira commitou.
   * Postgres, não Redis: `RedisService.claimOnce` falha aberto, o que
   * reabriria a corrida exatamente quando o Redis cai.
   *
   * Quem chama deve passar `tx` às checagens (`assertCanPublish(userId, tx)`) e
   * criar o recurso por `tx`; qualquer efeito externo (fila) vai DEPOIS do commit.
   */
  async withUserQuotaLock<T>(
    userId: string,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} FOR UPDATE`;
      return fn(tx);
    });
  }

  async assertCanGenerateAffiliateLink(
    userId: string,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const db = tx ?? this.prisma;
    const subscription = await db.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxAffiliateLinksPerMonth: true } },
      },
    });

    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para gerar links de afiliado');
    }

    const limit = subscription?.plan.maxAffiliateLinksPerMonth;
    if (limit == null) {
      return;
    }

    const usedThisMonth = await db.affiliateLink.count({
      where: { userId, createdAt: { gte: startOfCurrentMonth() } },
    });

    if (usedThisMonth >= limit) {
      throw new ForbiddenException(
        `Limite de ${limit} links de afiliado por mês do seu plano atingido`,
      );
    }
  }

  /**
   * Geração de texto por IA (custo na chave da plataforma): conta ativa, limite
   * por minuto (todas as linhas, inclusive cache hit) e cota mensal do plano
   * (só cached = false). Não exige automaticModeEnabled.
   */
  async assertCanGenerateAi(userId: string): Promise<void> {
    await this.assertUserActive(userId);

    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxAiGenerationsPerMonth: true } },
      },
    });
    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para gerar texto por IA');
    }

    const perMinute = this.config.get<number>('AI_MAX_GENERATIONS_PER_MINUTE', 5);
    const lastMinute = await this.prisma.aiGeneration.count({
      where: { userId, createdAt: { gte: new Date(Date.now() - 60_000) } },
    });
    if (lastMinute >= perMinute) {
      throw new HttpException(
        'Muitas gerações por IA em pouco tempo. Aguarde um minuto.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const limit = subscription?.plan.maxAiGenerationsPerMonth;
    if (limit == null) {
      return;
    }
    const usedThisMonth = await this.prisma.aiGeneration.count({
      where: { userId, cached: false, createdAt: { gte: startOfCurrentMonth() } },
    });
    if (usedThisMonth >= limit) {
      throw new ForbiddenException(
        `Limite de ${limit} gerações por IA por mês do seu plano atingido`,
      );
    }
  }

  /** Sem prompt, texto, IP nem user-agent: só o necessário para a cota. */
  async recordAiGeneration(userId: string, productId: string, cached: boolean): Promise<void> {
    await this.prisma.aiGeneration.create({ data: { userId, productId, cached } });
  }

  /**
   * Chamado sempre que um SalesPost novo vai ser criado (post manual em
   * SalesPostsService.create, ou execução de campanha em
   * CampaignsService.runOnce) — único ponto central que limita o VOLUME de
   * publicações por mês, já que o intervalo mínimo de uma campanha só limita
   * a frequência, não quantas publicações no total ela gera no mês.
   */
  async assertCanPublish(userId: string, tx?: Prisma.TransactionClient): Promise<void> {
    const db = tx ?? this.prisma;
    const subscription = await db.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxPublicationsPerMonth: true } },
      },
    });

    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para publicar automações');
    }

    const limit = subscription?.plan.maxPublicationsPerMonth;
    if (limit == null) {
      return;
    }

    // Só SCHEDULED e SENT consomem a quota (#63/#69): DRAFT (rascunho de
    // SEMI_AUTOMATIC ainda não aprovado), CANCELED e FAILED não são
    // publicações que aconteceram. É um count ao vivo, então um post que vira
    // FAILED depois de contar deixa de contar sem ajuste retroativo.
    const usedThisMonth = await db.salesPost.count({
      where: {
        userId,
        status: { in: ['SCHEDULED', 'SENT'] },
        createdAt: { gte: startOfCurrentMonth() },
      },
    });

    if (usedThisMonth >= limit) {
      throw new ForbiddenException(`Limite de ${limit} publicações por mês do seu plano atingido`);
    }
  }

  /**
   * Intervalo mínimo por canal (#68), independente da cota mensal de
   * `assertCanPublish`: "não antes de N segundos nesta conexão" vs. "não mais
   * que L por mês" — nenhum dos dois substitui o outro. Chamado por
   * `SalesPostsService.create` (post manual) e por `CampaignsService.runOnce`
   * só quando é um disparo manual (sem `jobId`); o worker agendado de
   * campanha já respeita o próprio `intervalMinutes` pelo agendamento do
   * BullMQ e nunca chama isto.
   *
   * O "momento" de um `SalesPostTarget` é aproximado pelo `createdAt` do
   * `SalesPost` dono (o alvo é criado junto, na mesma escrita) — o alvo em si
   * não tem campo de criação próprio.
   */
  async assertPublishCadence(
    userId: string,
    connectionIds: string[],
    minIntervalSeconds: number,
  ): Promise<void> {
    if (minIntervalSeconds <= 0 || connectionIds.length === 0) {
      return;
    }

    const since = new Date(Date.now() - minIntervalSeconds * 1000);
    const recentTarget = await this.prisma.salesPostTarget.findFirst({
      where: {
        connectionId: { in: connectionIds },
        status: { in: ['SENT', 'SCHEDULED'] },
        salesPost: { userId, createdAt: { gte: since } },
      },
      select: { id: true },
    });

    if (recentTarget) {
      throw new HttpException(
        'Intervalo mínimo entre publicações deste canal ainda não passou. Aguarde antes de publicar de novo.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /**
   * Chamado por ContentTemplatesService.create — único ponto que limita a
   * QUANTIDADE de ContentTemplate por usuário (nunca query ad hoc a
   * Plan/Subscription fora daqui, ver content-templates.service.ts).
   */
  async assertCanCreateTemplate(userId: string): Promise<void> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxContentTemplates: true } },
      },
    });

    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para criar templates');
    }

    const limit = subscription?.plan.maxContentTemplates;
    if (limit == null) {
      return;
    }

    const used = await this.prisma.contentTemplate.count({ where: { userId } });
    if (used >= limit) {
      throw new ForbiddenException(`Limite de ${limit} templates do seu plano atingido`);
    }
  }

  /**
   * Chamado por ChannelSignatureService.create — único ponto que limita a
   * QUANTIDADE de ChannelSignature por usuário.
   */
  async assertCanCreateChannelSignature(userId: string): Promise<void> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxChannelSignatures: true } },
      },
    });

    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para criar assinaturas de canal');
    }

    const limit = subscription?.plan.maxChannelSignatures;
    if (limit == null) {
      return;
    }

    const used = await this.prisma.channelSignature.count({ where: { userId } });
    if (used >= limit) {
      throw new ForbiddenException(`Limite de ${limit} assinaturas de canal do seu plano atingido`);
    }
  }
}
