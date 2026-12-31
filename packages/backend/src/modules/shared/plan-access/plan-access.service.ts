import { ForbiddenException, HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Marketplace, PlanTier, Prisma, SocialPlatform } from '../../../../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { consumePublicationPack, getPublicationPackBalance } from './publication-pack';

interface SubscriptionValidity {
  status: string;
  expiresAt: Date | null;
}

/** Marca, em `Subscription.provider`, a assinatura do teste grátis do cadastro (BR-PAY-022): ninguém cobrou. */
export const SIGNUP_TRIAL_PROVIDER = 'trial';
/** Plano do teste grátis do cadastro (sempre o ciclo mensal). */
export const SIGNUP_TRIAL_TIER: PlanTier = 'PRO';

function isSubscriptionValid(subscription: SubscriptionValidity | null): boolean {
  if (!subscription || subscription.status !== 'ACTIVE') {
    return false;
  }
  return !subscription.expiresAt || subscription.expiresAt > new Date();
}

/** Cliente Prisma (ou transação) que `assertCanPublish` precisa: assinatura e contagem de posts. */
export type PublishQuotaClient = Pick<
  PrismaService,
  'subscription' | 'salesPost' | 'publicationPackCredit'
>;
/** Transação que `assertCanCreateConnection` precisa: assinatura, contagem de conexões e a trava por usuário. */
export type ConnectionQuotaClient = Pick<
  PrismaService,
  'subscription' | 'socialConnection' | '$executeRaw'
>;
/** Motivo do alvo recusado quando `getEnabledPlatforms` não inclui a plataforma do canal. */
export const PLATFORM_NOT_IN_PLAN_MESSAGE = 'Plataforma não incluída no plano';

/** Transação que `assertCanActivateBot` precisa: assinatura, contagem de campanhas de bot e a trava por usuário. */
export type BotQuotaClient = Pick<PrismaService, 'subscription' | 'campaign' | '$executeRaw'>;
/** Transação que `assertCanCreateCanvasDesign` precisa: assinatura, contagem de artes e a trava por usuário. */
export type CanvasDesignQuotaClient = Pick<
  PrismaService,
  'subscription' | 'canvasDesign' | '$executeRaw'
>;
/** Cliente Prisma (ou transação) que `assertCanGenerateAffiliateLink` precisa. */
export type AffiliateLinkQuotaClient = Pick<PrismaService, 'subscription' | 'affiliateLink'>;

/**
 * Status que NÃO consomem a cota de publicações: rascunho nunca saiu (#63), CANCELED só vem de rascunho rejeitado
 * e FAILED não chegou ao canal (#69: campanha com canal quebrado não pode esgotar o mês). Por exclusão, de
 * propósito: um status novo (ex.: envio assistido) conta por padrão.
 */
export const QUOTA_FREE_SALES_POST_STATUSES = ['DRAFT', 'CANCELED', 'FAILED'] as const;

/**
 * Plataformas que o plano libera por acompanharem outra (#176): `WHATSAPP_ASSISTED` (envio assistido, sem API) vale
 * enquanto o plano incluir `WHATSAPP`. É um mapeamento central, sem backfill de `Plan.enabledPlatforms`: o valor novo
 * do enum não está nas listas dos planos existentes, e a restrição comercial é a mesma do WhatsApp (nenhum valor
 * comercial muda). A relação não é recíproca: só `WHATSAPP_ASSISTED` na lista não libera `WHATSAPP`.
 */
export const PLATFORMS_THAT_FOLLOW: Readonly<Partial<Record<SocialPlatform, SocialPlatform>>> = {
  WHATSAPP_ASSISTED: 'WHATSAPP',
  // A Z-API também vale com `WHATSAPP` no plano; o teto próprio (`maxZapiSendsPerDay`) é conferido à parte.
  WHATSAPP_ZAPI: 'WHATSAPP',
};

function startOfCurrentMonth(): Date {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/** Janela do mês de calendário (UTC) lida UMA vez: contagem e renovação não podem ver meses diferentes na virada. */
function currentMonthWindow(): { start: Date; end: Date } {
  const now = new Date();
  return {
    start: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)),
    end: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
  };
}

function formatRenewalDate(date: Date): string {
  return date.toLocaleDateString('pt-BR', { timeZone: 'UTC' });
}

/** Códigos 403 estáveis das cotas mensais de chat (BR-CHAT-008) e de sugestão de IA do canvas (BR-CANV-012). */
export const CHAT_MONTHLY_QUOTA = 'CHAT_MONTHLY_QUOTA';
export const CANVAS_AI_QUOTA = 'CANVAS_AI_QUOTA';

const PLAN_QUOTA_SELECT = {
  maxChatMessagesPerMonth: true,
  maxCanvasAiSuggestionsPerMonth: true,
} as const;

type MonthlyQuotaKind = 'chat' | 'canvas-ai';
type MonthlyQuotaField = 'maxChatMessagesPerMonth' | 'maxCanvasAiSuggestionsPerMonth';

const MONTHLY_QUOTAS: Record<
  MonthlyQuotaKind,
  { code: string; planField: MonthlyQuotaField; message: (limit: number, renews: string) => string }
> = {
  chat: {
    code: CHAT_MONTHLY_QUOTA,
    planField: 'maxChatMessagesPerMonth',
    message: (limit, renews) =>
      limit === 0
        ? `Seu plano não inclui mensagens no chat. A cota renova dia 1 (${renews}).`
        : `Você usou as ${limit} mensagens do chat deste mês. A cota renova dia 1 (${renews}).`,
  },
  'canvas-ai': {
    code: CANVAS_AI_QUOTA,
    planField: 'maxCanvasAiSuggestionsPerMonth',
    message: (limit, renews) =>
      limit === 0
        ? `Seu plano não inclui sugestões de IA no canvas. A cota renova dia 1 (${renews}).`
        : `Você usou as ${limit} sugestões de IA do canvas deste mês. A cota renova dia 1 (${renews}).`,
  },
};

/**
 * Cliente de uma `$transaction` (sem `$transaction`/`$connect`): o lock `pg_advisory_xact_lock` só vale dentro dela.
 * shortcut: o TS aceita o PrismaService por ser um superset; a disciplina de chamar só com o `tx` fica na revisão.
 */
export type MonthlyQuotaClient = Prisma.TransactionClient;

export interface MonthlyUsage {
  used: number;
  /** Nulo = ilimitado. */
  limit: number | null;
  /** Início do próximo mês (UTC): quando a cota renova. */
  resetsAt: Date;
}

export interface QuotaTicket {
  /** Devolve a reserva à cota (idempotente). */
  refund: () => Promise<void>;
}

interface UsageCounter {
  count(args: { where: { userId: string; createdAt: { gte: Date; lt?: Date } } }): Promise<number>;
  create(args: { data: { userId: string }; select: { id: true } }): Promise<{ id: string }>;
  deleteMany(args: { where: { id: string; userId: string } }): Promise<unknown>;
}

function monthlyUsageDelegate(
  db: Pick<PrismaService, 'chatUsage' | 'canvasAiSuggestionUsage'>,
  kind: MonthlyQuotaKind,
): UsageCounter {
  return (kind === 'chat' ? db.chatUsage : db.canvasAiSuggestionUsage) as unknown as UsageCounter;
}

@Injectable()
export class PlanAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  /**
   * Primeira assinatura de uma conta recém-criada (BR-PAY-002), pra ela usar a plataforma sem pagar antes.
   * Com `SIGNUP_TRIAL_DAYS` > 0 (BR-PAY-022), entra no Profissional mensal até `agora + N dias`, marcada com
   * `provider = 'trial'`; no vencimento, `expireOverdueSubscriptions` a devolve ao FREE (BR-PAY-011). Sem teste
   * (0 dias ou sem plano Profissional mensal ativo), entra no FREE sem vencimento. Sem plano nenhum cadastrado
   * (ex.: seed não rodado), não cria assinatura. Nunca sobrescreve uma assinatura existente: o teste é um só por conta.
   */
  async assignFreePlan(userId: string): Promise<void> {
    const startedAt = new Date();
    const trial = await this.signupTrial(startedAt);
    if (trial) {
      await this.prisma.subscription.upsert({
        where: { userId },
        update: {},
        create: {
          userId,
          planId: trial.planId,
          status: 'ACTIVE',
          startedAt,
          expiresAt: trial.expiresAt,
          currentPeriodStart: startedAt,
          currentPeriodEnd: trial.expiresAt,
          provider: SIGNUP_TRIAL_PROVIDER,
        },
      });
      return;
    }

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
        startedAt,
      },
    });
  }

  /** Plano e vencimento do teste do cadastro, ou null quando o teste está desligado ou o plano não existe. */
  private async signupTrial(now: Date): Promise<{ planId: string; expiresAt: Date } | null> {
    // O schema do env põe 7 por padrão; sem o valor (ex.: testes com ConfigService falso), não há teste.
    const days = this.config.get<number>('SIGNUP_TRIAL_DAYS') ?? 0;
    if (!Number.isInteger(days) || days <= 0) {
      return null;
    }
    const plan = await this.prisma.plan.findFirst({
      where: { tier: SIGNUP_TRIAL_TIER, billingCycle: 'MONTHLY', isActive: true },
      select: { id: true },
    });
    if (!plan) {
      return null;
    }
    return { planId: plan.id, expiresAt: new Date(now.getTime() + days * 24 * 60 * 60 * 1000) };
  }

  /**
   * Revoga o plano pago (reembolso/chargeback confirmados pelo provedor): volta a
   * assinatura ao plano FREE ativo (mesmo estado de `assignFreePlan`, sem
   * `expiresAt`) ou, se não houver plano FREE cadastrado, marca CANCELED. Quem não
   * tem assinatura não é afetado. Aceita o cliente de uma `$transaction` para o
   * chamador revogar na mesma transação que grava o evento do webhook.
   */
  async revokePaidPlan(
    userId: string,
    db: Pick<PrismaService, 'plan' | 'subscription'> = this.prisma,
    expiredBefore?: Date,
  ): Promise<void> {
    // `expiredBefore` (job de vencimento): a condição vai no UPDATE, então uma renovação que entrou entre a leitura
    // e a escrita não é rebaixada.
    const write = (data: Prisma.SubscriptionUncheckedUpdateManyInput) =>
      expiredBefore
        ? db.subscription.updateMany({
            where: { userId, status: 'ACTIVE', expiresAt: { lt: expiredBefore } },
            data,
          })
        : db.subscription.update({ where: { userId }, data });

    const subscription = await db.subscription.findUnique({
      where: { userId },
      select: { id: true },
    });
    if (!subscription) {
      return;
    }

    const freePlan = await db.plan.findFirst({
      where: { tier: 'FREE', isActive: true },
      select: { id: true },
    });

    if (!freePlan) {
      await write({
        status: 'CANCELED',
        expiresAt: null,
        cancelAtPeriodEnd: false,
        canceledAt: null,
      });
      return;
    }

    await write({
      planId: freePlan.id,
      status: 'ACTIVE',
      startedAt: new Date(),
      expiresAt: null,
      cancelAtPeriodEnd: false,
      canceledAt: null,
    });
  }

  /**
   * Assinatura paga vencida volta ao plano FREE (#93), pelo mesmo caminho do estorno (`revokePaidPlan`).
   * Idempotente: depois de rebaixada, a assinatura é FREE sem `expiresAt` e some do filtro.
   * shortcut: um usuário por vez (sem transação em lote); se o volume crescer, agrupar em lotes.
   */
  async expireOverdueSubscriptions(now: Date = new Date()): Promise<{ expired: number }> {
    const overdue = await this.prisma.subscription.findMany({
      where: { status: 'ACTIVE', expiresAt: { lt: now }, plan: { tier: { not: 'FREE' } } },
      select: { userId: true },
    });
    for (const { userId } of overdue) {
      await this.revokePaidPlan(userId, this.prisma, now);
    }
    return { expired: overdue.length };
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
   * Chamado por ApiKeyGuard — único ponto que decide se a conta pode usar a
   * API pública por chave (nunca query ad hoc a Subscription/Plan fora
   * daqui, ver api-key.guard.ts). `maxApiRequestsPerMonth` vem sempre que
   * existir assinatura, independente de `hasAccess`, porque o guard usa esse
   * número para a cota mensal mesmo quando quem chama já tem acesso.
   */
  async hasApiAccess(
    userId: string,
  ): Promise<{ hasAccess: boolean; maxApiRequestsPerMonth: number | null }> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { apiEnabled: true, maxApiRequestsPerMonth: true } },
      },
    });

    return {
      hasAccess: isSubscriptionValid(subscription) && !!subscription?.plan.apiEnabled,
      maxApiRequestsPerMonth: subscription?.plan.maxApiRequestsPerMonth ?? null,
    };
  }

  /**
   * Plataformas que o plano da assinatura válida libera (`Plan.enabledPlatforms`), ou `null` quando não há assinatura
   * válida: nesse caso quem decide é a outra checagem (`hasAutomationAccess`, `assertCanPublish`), não esta.
   * Único ponto da decisão por plataforma (#307, Fase 2): nenhuma query ad hoc a Plan/Subscription fora daqui.
   * Plataformas de `PLATFORMS_THAT_FOLLOW` entram quando a plataforma-base está liberada.
   */
  async getEnabledPlatforms(userId: string): Promise<ReadonlySet<SocialPlatform> | null> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { enabledPlatforms: true } },
      },
    });

    if (!subscription || !isSubscriptionValid(subscription)) {
      return null;
    }
    const enabled = new Set(subscription.plan.enabledPlatforms);
    for (const [follower, base] of Object.entries(PLATFORMS_THAT_FOLLOW) as [
      SocialPlatform,
      SocialPlatform,
    ][]) {
      if (enabled.has(base)) {
        enabled.add(follower);
      }
    }
    return enabled;
  }

  /**
   * Teto diário de envios pela Z-API do plano do usuário. 0 sem assinatura válida ou quando o plano não usa Z-API:
   * quem chama trata 0 como "recusar", nunca como "sem limite".
   */
  async getZapiDailyLimit(userId: string): Promise<number> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: { status: true, expiresAt: true, plan: { select: { maxZapiSendsPerDay: true } } },
    });
    return isSubscriptionValid(subscription) ? (subscription?.plan.maxZapiSendsPerDay ?? 0) : 0;
  }

  /**
   * Ritmo por canal do plano (#478): posts por canal em 24h (`null` = sem teto) e intervalo mínimo entre posts no
   * mesmo canal (`null` = vale o padrão do ambiente). Sem assinatura válida: 0 posts/dia, ou seja, recusa.
   */
  async getChannelPacing(
    userId: string,
  ): Promise<{ maxPostsPerDay: number | null; minIntervalMinutes: number | null }> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxPostsPerChannelPerDay: true, minChannelIntervalMinutes: true } },
      },
    });
    if (!isSubscriptionValid(subscription) || !subscription) {
      return { maxPostsPerDay: 0, minIntervalMinutes: null };
    }
    return {
      maxPostsPerDay: subscription.plan.maxPostsPerChannelPerDay,
      minIntervalMinutes: subscription.plan.minChannelIntervalMinutes,
    };
  }

  /**
   * Tetos do monitor de ofertas no plano do usuário (change add-offer-monitor): quantos monitores e quantas fontes por
   * monitor. Sem assinatura válida é 0, e 0 significa "o plano não inclui": quem chama trata como recusa, nunca como
   * "sem limite".
   */
  async getMonitorLimits(userId: string): Promise<{ maxMonitors: number; maxSources: number }> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxMonitors: true, maxMonitorSources: true } },
      },
    });
    if (!isSubscriptionValid(subscription) || !subscription) {
      return { maxMonitors: 0, maxSources: 0 };
    }
    return {
      maxMonitors: subscription.plan.maxMonitors,
      maxSources: subscription.plan.maxMonitorSources,
    };
  }

  /**
   * Bot próprio (BR-CHAN-020): token de bot do Telegram ou webhook do Discord do próprio usuário só com
   * `Plan.allowOwnBot`. O padrão é o bot da plataforma. Sem assinatura válida também recusa: quem não tem plano não
   * traz credencial própria (e `assertCanCreateConnection` já recusaria a conexão).
   */
  async assertCanUseOwnBot(userId: string): Promise<void> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: { status: true, expiresAt: true, plan: { select: { allowOwnBot: true } } },
    });
    if (!isSubscriptionValid(subscription) || !subscription?.plan.allowOwnBot) {
      throw new ForbiddenException(
        'Seu plano usa o bot do SIL: adicione o bot ao grupo ou canal. Bot próprio exige um plano com esse recurso',
      );
    }
  }

  /** 403 quando o plano do usuário não inclui a plataforma. Sem assinatura válida não decide (ver `getEnabledPlatforms`). */
  async assertCanUsePlatform(userId: string, platform: SocialPlatform): Promise<void> {
    await this.assertCanUsePlatforms(userId, [platform]);
  }

  /** Versão em lote: recusa se QUALQUER plataforma da lista estiver fora do plano, com uma consulta só. */
  async assertCanUsePlatforms(userId: string, platforms: readonly SocialPlatform[]): Promise<void> {
    const enabled = await this.getEnabledPlatforms(userId);
    if (enabled === null) {
      return;
    }
    const blocked = [...new Set(platforms)].find((platform) => !enabled.has(platform));
    if (blocked) {
      throw new ForbiddenException(`A plataforma ${blocked} não está incluída no seu plano`);
    }
  }

  async assertCanGenerateAffiliateLink(
    userId: string,
    db: AffiliateLinkQuotaClient = this.prisma,
  ): Promise<void> {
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
   * Preview de marketplace (POST /marketplace/preview) consome as credenciais de app da
   * plataforma nas APIs oficiais: conta ativa, assinatura válida, plano com direito
   * (maxMarketplacePreviewsPerMonth > 0 -> senão 403), limite por minuto (todas as linhas,
   * inclusive cache hit) e cota mensal (só cached = false) -> 429. Ver #79 e #209.
   */
  async assertCanPreviewMarketplace(userId: string): Promise<void> {
    await this.assertUserActive(userId);

    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxMarketplacePreviewsPerMonth: true } },
      },
    });
    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para pré-visualizar produtos');
    }

    const limit = subscription?.plan.maxMarketplacePreviewsPerMonth ?? 0;
    if (limit <= 0) {
      throw new ForbiddenException('Seu plano não inclui a pré-visualização de produtos');
    }

    const perMinute = this.config.get<number>('MARKETPLACE_PREVIEW_MAX_PER_MINUTE', 10);
    const lastMinute = await this.prisma.marketplacePreviewUsage.count({
      where: { userId, createdAt: { gte: new Date(Date.now() - 60_000) } },
    });
    if (lastMinute >= perMinute) {
      throw new HttpException(
        'Muitas pré-visualizações em pouco tempo. Aguarde um minuto.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const usedThisMonth = await this.prisma.marketplacePreviewUsage.count({
      where: { userId, cached: false, createdAt: { gte: startOfCurrentMonth() } },
    });
    if (usedThisMonth >= limit) {
      throw new HttpException(
        `Limite de ${limit} pré-visualizações por mês do seu plano atingido`,
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  /** Sem URL, IP nem corpo do provedor: só quem, quando, qual loja e o resultado. */
  async recordMarketplacePreview(
    userId: string,
    marketplace: Marketplace,
    outcome: { cached: boolean; success: boolean },
  ): Promise<void> {
    await this.prisma.marketplacePreviewUsage.create({
      data: { userId, marketplace, cached: outcome.cached, success: outcome.success },
    });
  }

  /**
   * Chamado sempre que um SalesPost novo vai ser criado (post manual em
   * SalesPostsService.create, ou execução de campanha em
   * CampaignsService.runOnce) — único ponto central que limita o VOLUME de
   * publicações por mês, já que o intervalo mínimo de uma campanha só limita
   * a frequência, não quantas publicações no total ela gera no mês.
   *
   * Rascunho (DRAFT) não conta: a cota é consumida ao sair de DRAFT (SalesPostsService.approve chama esta
   * checagem). `db` permite rodar dentro de uma transação já serializada pelo chamador (composer, #208).
   */
  async assertCanPublish(userId: string, db: PublishQuotaClient = this.prisma): Promise<void> {
    const subscription = await db.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxPublicationsPerMonth: true, automaticModeEnabled: true } },
      },
    });

    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para publicar automações');
    }
    // BR-PUB-003: publicar é recurso pago. A assinatura FREE é válida (ativa e sem vencimento), então só a flag do
    // plano separa quem pagou. Este é o ponto único dos caminhos de publicação (compositor, posts, campanhas): o
    // `PlanFeatureGuard` só cobre as rotas HTTP de /automation e deixaria o compositor passar.
    if (!subscription?.plan.automaticModeEnabled) {
      throw new ForbiddenException(
        'Seu plano não inclui publicação automática. Assine um plano com automação para publicar',
      );
    }

    const limit = subscription?.plan.maxPublicationsPerMonth;
    if (limit == null) {
      return;
    }

    const usedThisMonth = await db.salesPost.count({
      where: {
        userId,
        status: { notIn: [...QUOTA_FREE_SALES_POST_STATUSES] },
        createdAt: { gte: startOfCurrentMonth() },
      },
    });

    if (usedThisMonth >= limit) {
      // Passou da cota do plano: usa uma unidade do pacote de posts extras (#557), do que vence primeiro. Roda no
      // mesmo `db` da checagem, então dentro da transação do compositor o consumo e a criação do post são atômicos.
      if (await consumePublicationPack(db, userId)) {
        return;
      }
      throw new ForbiddenException(
        `Limite de ${limit} publicações por mês do seu plano atingido. Você pode comprar um pacote de posts extras na tela de Bots.`,
      );
    }
  }

  /**
   * Bots (conexões de canal) do usuário e o teto do plano (`Plan.maxSocialConnections`, BR-CHAN-005), só leitura, para a
   * tela de Bots. `limit` nulo = ilimitado. Conta todas as conexões, também as pausadas. Não decide nada: quem barra
   * é `assertCanCreateConnection`.
   */
  async getConnectionUsage(userId: string): Promise<{ used: number; limit: number | null }> {
    const [subscription, used] = await Promise.all([
      this.prisma.subscription.findUnique({
        where: { userId },
        select: { plan: { select: { maxSocialConnections: true } } },
      }),
      this.prisma.socialConnection.count({ where: { userId } }),
    ]);
    return { used, limit: subscription?.plan.maxSocialConnections ?? null };
  }

  /**
   * 403 quando o usuário não teria como usar um pacote de posts extras (#557): sem assinatura válida e plano com
   * publicação automática o `assertCanPublish` recusa antes de olhar o saldo, e plano sem limite mensal nunca chega a
   * ele. Evita cobrar R$ pelo que nunca seria gasto. Chamado antes de criar o checkout do pacote.
   */
  async assertCanBuyPublicationPack(userId: string): Promise<void> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxPublicationsPerMonth: true, automaticModeEnabled: true } },
      },
    });
    if (!isSubscriptionValid(subscription) || !subscription?.plan.automaticModeEnabled) {
      throw new ForbiddenException(
        'Pacote de posts extras exige um plano com publicação automática',
      );
    }
    if (subscription.plan.maxPublicationsPerMonth == null) {
      throw new ForbiddenException(
        'Seu plano não tem limite mensal de publicações: o pacote de posts extras não é necessário',
      );
    }
  }

  /** Tier do plano da assinatura válida, ou `null` sem assinatura válida (quem chama não mostra bot nenhum). */
  async getPlanTier(userId: string): Promise<PlanTier | null> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: { status: true, expiresAt: true, plan: { select: { tier: true } } },
    });
    return isSubscriptionValid(subscription) ? (subscription?.plan.tier ?? null) : null;
  }

  /**
   * Teto de bots prontos ativos (`Plan.maxActiveBots`, 0 = nenhum; #578, design D5). Conta campanhas com
   * `botTemplateId` em ACTIVE ou DRAFT; PAUSED e COMPLETED liberam a vaga. Chamado DENTRO da transação da ativação,
   * com a trava por usuário, para duas ativações simultâneas com uma vaga só não passarem as duas.
   * Ativar um rascunho passa `['ACTIVE']`: ele próprio e os outros rascunhos já contam como DRAFT, e depois de um
   * downgrade podem ser mais que o teto.
   */
  async assertCanActivateBot(
    userId: string,
    db: BotQuotaClient,
    statuses: ('ACTIVE' | 'DRAFT')[] = ['ACTIVE', 'DRAFT'],
  ): Promise<void> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`bot-activation:${userId}`}::text, 0))`;

    const subscription = await db.subscription.findUnique({
      where: { userId },
      select: { status: true, expiresAt: true, plan: { select: { maxActiveBots: true } } },
    });
    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para ativar bots prontos');
    }

    const limit = subscription?.plan.maxActiveBots ?? 0;
    if (limit <= 0) {
      throw new ForbiddenException('Seu plano não inclui bots prontos');
    }
    const used = await db.campaign.count({
      where: { userId, botTemplateId: { not: null }, status: { in: statuses } },
    });
    if (used >= limit) {
      throw new ForbiddenException(`Limite de ${limit} bots ativos do seu plano atingido`);
    }
  }

  /** Bots prontos ativos do usuário e o teto do plano, só leitura, para a galeria. Mesma contagem de `assertCanActivateBot`. */
  async getBotUsage(userId: string): Promise<{ used: number; limit: number }> {
    const [subscription, used] = await Promise.all([
      this.prisma.subscription.findUnique({
        where: { userId },
        select: { status: true, expiresAt: true, plan: { select: { maxActiveBots: true } } },
      }),
      this.prisma.campaign.count({
        where: { userId, botTemplateId: { not: null }, status: { in: ['ACTIVE', 'DRAFT'] } },
      }),
    ]);
    return {
      used,
      limit: isSubscriptionValid(subscription) ? (subscription?.plan.maxActiveBots ?? 0) : 0,
    };
  }

  /**
   * Teto de grupos/canais conectados (`Plan.maxSocialConnections`; nulo = ilimitado, 0 = nenhum). Único ponto da
   * regra: todo caminho que cria `SocialConnection` chama isto DENTRO da transação da criação. A trava por usuário
   * (advisory, solta no fim da transação) faz duas criações simultâneas com uma vaga só não passarem as duas. Conta
   * todas as conexões, ativas ou não; quem passa do teto por downgrade mantém as que tem e só não cria novas.
   */
  async assertCanCreateConnection(userId: string, db: ConnectionQuotaClient): Promise<void> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`social-connection:${userId}`}::text, 0))`;

    const subscription = await db.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxSocialConnections: true } },
      },
    });

    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para conectar grupos ou canais');
    }

    const limit = subscription?.plan.maxSocialConnections;
    if (limit == null) {
      return;
    }
    if (limit === 0) {
      throw new ForbiddenException(
        'Seu plano não inclui conexão de grupos ou canais. Assine um plano com automação',
      );
    }

    const used = await db.socialConnection.count({ where: { userId } });
    if (used >= limit) {
      throw new ForbiddenException(
        `Limite de ${limit} grupos ou canais conectados do seu plano atingido`,
      );
    }
  }

  /**
   * Teto de artes do canvas (`Plan.maxCanvasDesigns`; nulo = ilimitado; BR-CANV-011). Chamado DENTRO da transação
   * que cria a arte (criar e duplicar), com a trava por usuário, para duas criações simultâneas com uma vaga só não
   * passarem as duas. Modelos (`isTemplate`) não contam. Quem passa do teto por downgrade mantém as que tem.
   */
  async assertCanCreateCanvasDesign(userId: string, db: CanvasDesignQuotaClient): Promise<void> {
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`canvas-design:${userId}`}::text, 0))`;

    const subscription = await db.subscription.findUnique({
      where: { userId },
      select: { status: true, expiresAt: true, plan: { select: { maxCanvasDesigns: true } } },
    });
    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para criar artes');
    }

    const limit = subscription?.plan.maxCanvasDesigns;
    if (limit == null) {
      return;
    }
    const used = await db.canvasDesign.count({ where: { userId, isTemplate: false } });
    if (used >= limit) {
      throw new ForbiddenException({
        code: 'CANVAS_PLAN_LIMIT',
        message: `Limite de ${limit} artes do seu plano atingido`,
      });
    }
  }

  /**
   * Cota mensal do chat (`Plan.maxChatMessagesPerMonth`; BR-CHAT-008). Chamado DENTRO de transação (trava por
   * usuário+tipo): conta os usos do mês de calendário e recusa no teto. Sem assinatura válida vale o plano FREE.
   * Quem só confere antes e grava depois (`recordChatMessage`) deve fazer os dois na mesma transação; quem precisa
   * reservar antes do stream e devolver se recusar usa `reserveChatMessage`.
   */
  async assertCanChatThisMonth(userId: string, db: MonthlyQuotaClient): Promise<void> {
    await this.assertMonthlyQuota('chat', userId, db);
  }

  /** Grava 1 mensagem de chat usada (chamar só depois de `assertCanChatThisMonth`, na mesma transação). */
  async recordChatMessage(userId: string, db: MonthlyQuotaClient): Promise<void> {
    await db.chatUsage.create({ data: { userId } });
  }

  /**
   * Reserva atômica (confere + grava numa transação própria) para o guard do chat reservar ANTES do stream.
   * Devolve um ticket: `refund()` apaga a reserva (idempotente) se a mensagem for recusada ou falhar.
   * Lança 403 `CHAT_MONTHLY_QUOTA` quando o teto foi atingido.
   */
  async reserveChatMessage(userId: string): Promise<QuotaTicket> {
    return this.reserveMonthly('chat', userId);
  }

  /**
   * Cota mensal de sugestões de IA do canvas (`Plan.maxCanvasAiSuggestionsPerMonth`; BR-CANV-012): reserva ANTES do
   * modelo, para a chamada não segurar conexão do banco; `refund()` se nenhuma variação sair. 403 `CANVAS_AI_QUOTA`.
   */
  async reserveCanvasAiSuggestion(userId: string): Promise<QuotaTicket> {
    return this.reserveMonthly('canvas-ai', userId);
  }

  // shortcut: se o processo cair entre a reserva e o estorno, o uso fica contado; se incomodar, expirar reservas.
  private async reserveMonthly(kind: MonthlyQuotaKind, userId: string): Promise<QuotaTicket> {
    const id = await this.prisma.$transaction(async (tx) => {
      await this.assertMonthlyQuota(kind, userId, tx);
      const row = await monthlyUsageDelegate(tx, kind).create({
        data: { userId },
        select: { id: true },
      });
      return row.id;
    });
    return {
      refund: async () => {
        await monthlyUsageDelegate(this.prisma, kind).deleteMany({ where: { id, userId } });
      },
    };
  }

  /** Leitura para a UI: uso do mês, teto (nulo = ilimitado) e quando renova. Não decide nada. */
  async getChatUsage(userId: string): Promise<MonthlyUsage> {
    return this.readMonthlyUsage('chat', userId);
  }

  async getCanvasAiUsage(userId: string): Promise<MonthlyUsage> {
    return this.readMonthlyUsage('canvas-ai', userId);
  }

  private async resolveMonthlyLimit(
    kind: MonthlyQuotaKind,
    userId: string,
    db: Pick<PrismaService, 'subscription' | 'plan'>,
  ): Promise<number | null> {
    const field = MONTHLY_QUOTAS[kind].planField;
    const subscription = await db.subscription.findUnique({
      where: { userId },
      select: { status: true, expiresAt: true, plan: { select: PLAN_QUOTA_SELECT } },
    });
    if (isSubscriptionValid(subscription) && subscription) {
      return subscription.plan[field];
    }
    const free = await db.plan.findFirst({
      where: { tier: 'FREE', isActive: true },
      // MONTHLY vem antes de YEARLY no enum: escolha determinística se houver mais de uma linha FREE.
      orderBy: { billingCycle: 'asc' },
      select: PLAN_QUOTA_SELECT,
    });
    // Sem plano FREE cadastrado: fecha (0) em vez de liberar custo de IA sem teto.
    return free ? free[field] : 0;
  }

  private async assertMonthlyQuota(
    kind: MonthlyQuotaKind,
    userId: string,
    db: MonthlyQuotaClient,
  ): Promise<void> {
    const cfg = MONTHLY_QUOTAS[kind];
    await db.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${kind}:${userId}`}::text, 0))`;
    const limit = await this.resolveMonthlyLimit(kind, userId, db);
    if (limit == null) {
      return;
    }
    const { start, end } = currentMonthWindow();
    const used =
      limit === 0
        ? 0
        : await monthlyUsageDelegate(db, kind).count({
            where: { userId, createdAt: { gte: start, lt: end } },
          });
    if (limit === 0 || used >= limit) {
      throw new ForbiddenException({
        code: cfg.code,
        message: cfg.message(limit, formatRenewalDate(end)),
      });
    }
  }

  private async readMonthlyUsage(kind: MonthlyQuotaKind, userId: string): Promise<MonthlyUsage> {
    const { start, end } = currentMonthWindow();
    const [limit, used] = await Promise.all([
      this.resolveMonthlyLimit(kind, userId, this.prisma),
      monthlyUsageDelegate(this.prisma, kind).count({
        where: { userId, createdAt: { gte: start, lt: end } },
      }),
    ]);
    return { used, limit, resetsAt: end };
  }

  /**
   * Consumo da cota mensal de publicações, só leitura (mesma contagem de `assertCanPublish`), para o usuário ver
   * quanto já usou. `limit` nulo = ilimitado. Não decide nem altera nada: quem barra é `assertCanPublish`.
   */
  async getPublicationUsage(
    userId: string,
  ): Promise<{ used: number; limit: number | null; extra: number }> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: { plan: { select: { maxPublicationsPerMonth: true } } },
    });
    const used = await this.prisma.salesPost.count({
      where: {
        userId,
        status: { notIn: [...QUOTA_FREE_SALES_POST_STATUSES] },
        createdAt: { gte: startOfCurrentMonth() },
      },
    });
    return {
      used,
      limit: subscription?.plan.maxPublicationsPerMonth ?? null,
      extra: await getPublicationPackBalance(this.prisma, userId),
    };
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

  /** Chamado por ChannelListsService.create: único ponto que limita a QUANTIDADE de listas por usuário. */
  async assertCanCreateChannelList(userId: string): Promise<void> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxChannelLists: true } },
      },
    });

    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para criar listas de canais');
    }

    const limit = subscription?.plan.maxChannelLists;
    if (limit == null) {
      return;
    }

    const used = await this.prisma.channelList.count({ where: { userId } });
    if (used >= limit) {
      throw new ForbiddenException(`Limite de ${limit} listas de canais do seu plano atingido`);
    }
  }

  /**
   * Chamado ao adicionar uma conexão a uma lista: limita as conexões POR LISTA. O chamador já
   * confirmou que a lista é do usuário; a contagem ainda filtra pelo dono da lista.
   */
  async assertCanAddChannelListItem(userId: string, channelListId: string): Promise<void> {
    const subscription = await this.prisma.subscription.findUnique({
      where: { userId },
      select: {
        status: true,
        expiresAt: true,
        plan: { select: { maxChannelListItems: true } },
      },
    });

    if (!isSubscriptionValid(subscription)) {
      throw new ForbiddenException('Assinatura ativa necessária para editar listas de canais');
    }

    const limit = subscription?.plan.maxChannelListItems;
    if (limit == null) {
      return;
    }

    const used = await this.prisma.channelListItem.count({
      where: { channelListId, channelList: { userId } },
    });
    if (used >= limit) {
      throw new ForbiddenException(`Limite de ${limit} canais por lista do seu plano atingido`);
    }
  }
}
