"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { ReportsSkeleton } from "@/components/skeletons/page-skeletons";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { BusinessOverviewReport } from "./business-overview-report";
import { CampaignsReport } from "./campaigns-report";
import { MyAffiliateLinksReport } from "./my-affiliate-links-report";

export function ReportsPage() {
  const { user, isLoading: isAuthLoading } = useAuth();

  if (isAuthLoading) {
    return <ReportsSkeleton />;
  }

  if (!user) {
    return <SessionRequired message="Você precisa estar logado para ver relatórios." />;
  }

  const isAdmin = user.role === "ADMIN";

  return (
    <div>
      <PageHeader
        description={`Acompanhe o desempenho dos seus links de afiliado${isAdmin ? " e da plataforma" : ""}`}
      />

      <Tabs defaultValue="mine" className="mt-6">
        <TabsList className="h-auto max-w-full flex-wrap justify-start">
          <TabsTrigger value="mine">Minha visão</TabsTrigger>
          <TabsTrigger value="campaigns">Automações</TabsTrigger>
          {isAdmin && <TabsTrigger value="overview">Visão geral</TabsTrigger>}
        </TabsList>
        <TabsContent value="mine">
          <MyAffiliateLinksReport />
        </TabsContent>
        <TabsContent value="campaigns">
          <CampaignsReport />
        </TabsContent>
        {isAdmin && (
          <TabsContent value="overview">
            <BusinessOverviewReport />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
