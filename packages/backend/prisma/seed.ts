import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { BillingCycle, PlanTier, PrismaClient } from '../generated/prisma/client';
import { CHAT_CANVAS_QUOTAS } from './plan-quotas';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

interface PlanSeed {
  tier: PlanTier;
  billingCycle: BillingCycle;
  name: string;
  priceInCents: number;
  maxAffiliateLinksPerMonth: number | null;
  apiEnabled: boolean;
  automaticModeEnabled: boolean;
  maxApiRequestsPerMonth: number | null;
  maxPublicationsPerMonth: number | null;
  maxTeamMembers: number;
  maxAiGenerationsPerMonth: number;
  maxChannelLists: number | null;
  maxChannelListItems: number | null;
  maxSocialConnections: number | null;
  // Ausente = 0, o padrão da coluna (o plano não inclui).
  maxActiveBots?: number;
  maxMonitors?: number;
  maxMonitorSources?: number;
  // Envios por dia pela Z-API (WhatsApp em grupos). 0 = o plano não usa. Valores PROVISÓRIOS: o dono define (docs/ZAPI_WHATSAPP_GRUPOS.md).
  maxZapiSendsPerDay: number;
  maxMarketplacePreviewsPerMonth: number;
  // Cotas do chat e do canvas (null = ilimitado). Valores em prisma/plan-quotas.ts; artes salvas confirmadas pelo dono em 2026-12-14.
  maxChatMessagesPerMonth: number | null;
  maxCanvasAiSuggestionsPerMonth: number | null;
  maxCanvasDesigns: number | null;
}

type PlanBase = Omit<
  PlanSeed,
  'maxChatMessagesPerMonth' | 'maxCanvasAiSuggestionsPerMonth' | 'maxCanvasDesigns'
>;

const planBases: PlanBase[] = [
  {
    tier: 'FREE',
    billingCycle: 'MONTHLY',
    name: 'Grátis',
    priceInCents: 0,
    maxAffiliateLinksPerMonth: 10,
    apiEnabled: false,
    automaticModeEnabled: false,
    maxApiRequestsPerMonth: null,
    maxPublicationsPerMonth: null,
    maxTeamMembers: 1,
    maxAiGenerationsPerMonth: 10,
    maxChannelLists: 1,
    maxChannelListItems: 5,
    maxSocialConnections: 0,
    maxZapiSendsPerDay: 0,
    maxMarketplacePreviewsPerMonth: 20,
  },
  {
    tier: 'STARTER',
    billingCycle: 'MONTHLY',
    name: 'Iniciante',
    priceInCents: 1990,
    maxAffiliateLinksPerMonth: 100,
    apiEnabled: false,
    automaticModeEnabled: false,
    maxApiRequestsPerMonth: null,
    maxPublicationsPerMonth: null,
    maxTeamMembers: 1,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: 3,
    maxChannelListItems: 10,
    maxSocialConnections: 1,
    maxZapiSendsPerDay: 0,
    maxMarketplacePreviewsPerMonth: 200,
  },
  {
    tier: 'STARTER',
    billingCycle: 'YEARLY',
    name: 'Iniciante',
    priceInCents: 19900,
    maxAffiliateLinksPerMonth: 100,
    apiEnabled: false,
    automaticModeEnabled: false,
    maxApiRequestsPerMonth: null,
    maxPublicationsPerMonth: null,
    maxTeamMembers: 1,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: 3,
    maxChannelListItems: 10,
    maxSocialConnections: 1,
    maxZapiSendsPerDay: 0,
    maxMarketplacePreviewsPerMonth: 200,
  },
  {
    tier: 'PRO',
    billingCycle: 'MONTHLY',
    name: 'Profissional',
    priceInCents: 4990,
    maxAffiliateLinksPerMonth: null,
    apiEnabled: true,
    automaticModeEnabled: true,
    maxApiRequestsPerMonth: 5000,
    maxPublicationsPerMonth: 500,
    maxTeamMembers: 1,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: 10,
    maxChannelListItems: 30,
    maxSocialConnections: 5,
    maxZapiSendsPerDay: 60,
    maxMarketplacePreviewsPerMonth: 200,
  },
  {
    tier: 'PRO',
    billingCycle: 'YEARLY',
    name: 'Profissional',
    priceInCents: 49900,
    maxAffiliateLinksPerMonth: null,
    apiEnabled: true,
    automaticModeEnabled: true,
    maxApiRequestsPerMonth: 5000,
    maxPublicationsPerMonth: 500,
    maxTeamMembers: 1,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: 10,
    maxChannelListItems: 30,
    maxSocialConnections: 5,
    maxZapiSendsPerDay: 60,
    maxMarketplacePreviewsPerMonth: 200,
  },
  {
    tier: 'BUSINESS',
    billingCycle: 'MONTHLY',
    name: 'Agência',
    priceInCents: 12990,
    maxAffiliateLinksPerMonth: null,
    apiEnabled: true,
    automaticModeEnabled: true,
    maxApiRequestsPerMonth: 50000,
    maxPublicationsPerMonth: 5000,
    maxTeamMembers: 5,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: 30,
    maxChannelListItems: 100,
    maxSocialConnections: 20,
    maxZapiSendsPerDay: 150,
    maxMarketplacePreviewsPerMonth: 200,
  },
  {
    tier: 'BUSINESS',
    billingCycle: 'YEARLY',
    name: 'Agência',
    priceInCents: 129900,
    maxAffiliateLinksPerMonth: null,
    apiEnabled: true,
    automaticModeEnabled: true,
    maxApiRequestsPerMonth: 50000,
    maxPublicationsPerMonth: 5000,
    maxTeamMembers: 5,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: 30,
    maxChannelListItems: 100,
    maxSocialConnections: 20,
    maxZapiSendsPerDay: 150,
    maxMarketplacePreviewsPerMonth: 200,
  },
  {
    tier: 'ENTERPRISE',
    billingCycle: 'MONTHLY',
    name: 'Enterprise',
    priceInCents: 29900,
    maxAffiliateLinksPerMonth: null,
    apiEnabled: true,
    automaticModeEnabled: true,
    maxApiRequestsPerMonth: null,
    maxPublicationsPerMonth: null,
    maxTeamMembers: 20,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: null,
    maxChannelListItems: null,
    maxSocialConnections: null,
    maxZapiSendsPerDay: 300,
    maxMarketplacePreviewsPerMonth: 200,
  },
  {
    tier: 'ENTERPRISE',
    billingCycle: 'YEARLY',
    name: 'Enterprise',
    priceInCents: 299000,
    maxAffiliateLinksPerMonth: null,
    apiEnabled: true,
    automaticModeEnabled: true,
    maxApiRequestsPerMonth: null,
    maxPublicationsPerMonth: null,
    maxTeamMembers: 20,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: null,
    maxChannelListItems: null,
    maxSocialConnections: null,
    maxZapiSendsPerDay: 300,
    maxMarketplacePreviewsPerMonth: 200,
  },
  // Planos por grupos ativos (#688). Preço e nº de grupos: informados pelo dono em 2026-11-30. Bots prontos no Pro e no
  // Master e monitor só no Master: pedido do dono em 2026-12-31; as QUANTIDADES são provisórias. TODO o resto também é
  // PROVISÓRIO (copiado do Profissional).
  {
    tier: 'GRUPOS_START',
    billingCycle: 'MONTHLY',
    name: 'Start',
    priceInCents: 4990,
    maxAffiliateLinksPerMonth: null,
    apiEnabled: false,
    automaticModeEnabled: true,
    maxApiRequestsPerMonth: null,
    maxPublicationsPerMonth: 500,
    maxTeamMembers: 1,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: 10,
    maxChannelListItems: 30,
    maxSocialConnections: 1,
    maxZapiSendsPerDay: 60,
    maxMarketplacePreviewsPerMonth: 200,
  },
  {
    tier: 'GRUPOS_PLUS',
    billingCycle: 'MONTHLY',
    name: 'Plus',
    priceInCents: 6990,
    maxAffiliateLinksPerMonth: null,
    apiEnabled: false,
    automaticModeEnabled: true,
    maxApiRequestsPerMonth: null,
    maxPublicationsPerMonth: 500,
    maxTeamMembers: 1,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: 10,
    maxChannelListItems: 30,
    maxSocialConnections: 3,
    maxZapiSendsPerDay: 60,
    maxMarketplacePreviewsPerMonth: 200,
  },
  {
    tier: 'GRUPOS_PRO',
    billingCycle: 'MONTHLY',
    name: 'Pro',
    priceInCents: 8990,
    maxAffiliateLinksPerMonth: null,
    apiEnabled: false,
    automaticModeEnabled: true,
    maxApiRequestsPerMonth: null,
    maxPublicationsPerMonth: 500,
    maxTeamMembers: 1,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: 10,
    maxChannelListItems: 30,
    maxSocialConnections: 5,
    maxActiveBots: 5,
    maxZapiSendsPerDay: 60,
    maxMarketplacePreviewsPerMonth: 200,
  },
  {
    tier: 'GRUPOS_MASTER',
    billingCycle: 'MONTHLY',
    name: 'Master',
    priceInCents: 14990,
    maxAffiliateLinksPerMonth: null,
    apiEnabled: false,
    automaticModeEnabled: true,
    maxApiRequestsPerMonth: null,
    maxPublicationsPerMonth: 500,
    maxTeamMembers: 1,
    maxAiGenerationsPerMonth: 100,
    maxChannelLists: 10,
    maxChannelListItems: 30,
    maxSocialConnections: 10,
    maxActiveBots: 10,
    maxMonitors: 1,
    maxMonitorSources: 5,
    maxZapiSendsPerDay: 60,
    maxMarketplacePreviewsPerMonth: 200,
  },
];

// Anual dos planos por grupos: 12 mensalidades com 30% de desconto (pedido do dono em 2026-12-31).
const groupYearly: PlanBase[] = planBases
  .filter((plan) => plan.tier.startsWith('GRUPOS_'))
  .map((plan) => ({
    ...plan,
    billingCycle: 'YEARLY',
    priceInCents: Math.round(plan.priceInCents * 12 * 0.7),
  }));

const plans: PlanSeed[] = [...planBases, ...groupYearly].map((plan) => {
  const [chat, canvasAi, designs] = CHAT_CANVAS_QUOTAS[plan.tier];
  return {
    ...plan,
    maxChatMessagesPerMonth: chat,
    maxCanvasAiSuggestionsPerMonth: canvasAi,
    maxCanvasDesigns: designs,
  };
});

// Preços USD/EUR APROVADOS pelo dono em 2026-11-16 (menor unidade: centavos). Vieram do preço em BRL pelo câmbio de
// referência do BCE do dia (1 EUR = 1,1014 USD = 6,2838 BRL), arredondado para cima até o próximo "x,99". Não é
// recalculado: o runtime nunca converte câmbio, vale a linha de PlanPrice. Plano gratuito não tem preço em moeda
// estrangeira. O checkout atual cobra só em BRL; estas linhas ficam para uma venda em outra moeda no futuro.
const FOREIGN_PRICES_MINOR: Record<string, { usd: number; eur: number }> = {
  'STARTER:MONTHLY': { usd: 399, eur: 399 },
  'STARTER:YEARLY': { usd: 3499, eur: 3199 },
  'PRO:MONTHLY': { usd: 899, eur: 799 },
  'PRO:YEARLY': { usd: 8799, eur: 7999 },
  'BUSINESS:MONTHLY': { usd: 2299, eur: 2099 },
  'BUSINESS:YEARLY': { usd: 22799, eur: 20699 },
  'ENTERPRISE:MONTHLY': { usd: 5299, eur: 4799 },
  'ENTERPRISE:YEARLY': { usd: 52499, eur: 47599 },
};

async function seedPlanPrices(planId: string, planKey: string, priceInCents: number) {
  const foreign = FOREIGN_PRICES_MINOR[planKey];
  const prices: Array<{ currency: string; amountMinor: number }> = [
    { currency: 'brl', amountMinor: priceInCents },
    { currency: 'usd', amountMinor: foreign?.usd ?? 0 },
    { currency: 'eur', amountMinor: foreign?.eur ?? 0 },
  ];
  for (const price of prices) {
    if (price.amountMinor <= 0) {
      continue;
    }
    await prisma.planPrice.upsert({
      where: { planId_currency: { planId, currency: price.currency } },
      // `update` só mexe em BRL (espelho de priceInCents): USD/EUR ajustados pelo produto não são sobrescritos.
      update: price.currency === 'brl' ? { amountMinor: price.amountMinor } : {},
      create: { planId, ...price },
    });
  }
}

async function main() {
  for (const plan of plans) {
    const saved = await prisma.plan.upsert({
      where: {
        tier_billingCycle: {
          tier: plan.tier,
          billingCycle: plan.billingCycle,
        },
      },
      update: plan,
      create: plan,
    });
    await seedPlanPrices(saved.id, `${plan.tier}:${plan.billingCycle}`, plan.priceInCents);
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
