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

async function main() {
  for (const plan of plans) {
    await prisma.plan.upsert({
      where: {
        tier_billingCycle: {
          tier: plan.tier,
          billingCycle: plan.billingCycle,
        },
      },
      update: plan,
      create: plan,
    });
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
