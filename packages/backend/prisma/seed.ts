import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { BillingCycle, PlanTier, PrismaClient } from '../generated/prisma/client';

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
  maxMarketplacePreviewsPerMonth: number;
}

const plans: PlanSeed[] = [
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
    maxMarketplacePreviewsPerMonth: 200,
  },
];

// PROPOSTA PARA REVISÃO DO PRODUTO (nada aqui foi aprovado): preços USD/EUR derivados do BRL por uma taxa de
// referência (1 USD ~ 5,50 BRL; 1 EUR ~ 6,00 BRL) e arredondados para o próximo "x,99". O runtime nunca converte
// câmbio: o que vale é a linha de PlanPrice. Plano gratuito (0) não tem preço em moeda estrangeira.
const REFERENCE_BRL_PER_UNIT: Record<'usd' | 'eur', number> = { usd: 5.5, eur: 6 };

function proposedMinorPrice(brlCents: number, currency: 'usd' | 'eur'): number {
  if (brlCents <= 0) {
    return 0;
  }
  const major = brlCents / 100 / REFERENCE_BRL_PER_UNIT[currency];
  return Math.ceil(major) * 100 - 1;
}

async function seedPlanPrices(planId: string, priceInCents: number) {
  const prices: Array<{ currency: string; amountMinor: number }> = [
    { currency: 'brl', amountMinor: priceInCents },
    { currency: 'usd', amountMinor: proposedMinorPrice(priceInCents, 'usd') },
    { currency: 'eur', amountMinor: proposedMinorPrice(priceInCents, 'eur') },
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
    await seedPlanPrices(saved.id, plan.priceInCents);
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
