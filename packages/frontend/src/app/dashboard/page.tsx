"use client";

import { format } from "date-fns";
import { ptBR } from "date-fns/locale";

import { useAuth } from "../../components/auth/auth-provider";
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
            Aqui está a visão geral do seu sistema de feedback
          </p>
        </div>
      </BlurFade>

      <BlurFade delay={0.05} inView>
        <StatsCards />
      </BlurFade>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <BlurFade delay={0.1} inView className="lg:col-span-2">
          <FeedbackChart />
        </BlurFade>
        <BlurFade delay={0.15} inView>
          <ActivityFeed />
        </BlurFade>
      </div>

      <BlurFade delay={0.2} inView className="mt-6">
        <AutomationPipelineDiagram />
      </BlurFade>
    </DashboardShell>
  );
}
