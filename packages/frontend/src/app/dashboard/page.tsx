"use client";

import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

import { useAuth } from "../../components/auth/auth-provider";
import { RealTimeStats } from "../../components/dashboard/real-time-stats";
import { MarketplaceBreakdown } from "../../components/dashboard/marketplace-breakdown";
import { TopProducts } from "../../components/dashboard/top-products";
import { MarketplaceCarousel } from "../../components/dashboard/marketplace-carousel";
import { AutomationPipelineDiagram } from "../../components/dashboard/automation-pipeline-diagram";
import { FeedbackChart } from "../../components/dashboard/feedback-chart";
import { StatsCards } from "../../components/dashboard/stats-cards";
import { DashboardShell } from "../../components/layout/dashboard-shell";
import { BlurFade } from "../../components/magicui/blur-fade";
import { ActivityFeed } from "../../components/profile/activity-feed";

export default function DashboardPage() {
  const { user } = useAuth();
  const firstName = user?.name?.trim().split(" ")[0];
  const today = format(new Date(), "EEEE, d 'de' MMMM", { locale: ptBR });

  return (
    <DashboardShell title="Dashboard">
      <BlurFade inView>
        <div className="mb-8">
          <p className="text-sm font-medium capitalize text-primary">{today}</p>
          <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            {firstName ? `Olá, ${firstName}` : "Visão geral"}
          </h2>
          <p className="mt-2 text-muted-foreground">
            Analytics de afiliado em tempo real
          </p>
        </div>
      </BlurFade>

      {/* Real-time stats from API */}
      <BlurFade delay={0.05} inView>
        <RealTimeStats />
      </BlurFade>

      {/* Marketplace Carousel */}
      <BlurFade delay={0.08} inView className="mt-8">
        <MarketplaceCarousel />
      </BlurFade>

      {/* Legacy stats cards */}
      <BlurFade delay={0.1} inView className="mt-8">
        <StatsCards />
      </BlurFade>

      {/* Analytics grid */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <BlurFade delay={0.15} inView className="lg:col-span-2">
          <MarketplaceBreakdown />
        </BlurFade>
        <BlurFade delay={0.2} inView>
          <TopProducts />
        </BlurFade>
      </div>

      {/* Feedback chart */}
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <BlurFade delay={0.25} inView className="lg:col-span-2">
          <FeedbackChart />
        </BlurFade>
        <BlurFade delay={0.3} inView>
          <ActivityFeed />
        </BlurFade>
      </div>

      {/* Automation pipeline */}
      <BlurFade delay={0.35} inView className="mt-8">
        <AutomationPipelineDiagram />
      </BlurFade>
    </DashboardShell>
  );
}
