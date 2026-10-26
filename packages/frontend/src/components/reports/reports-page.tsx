"use client";

import { useAuth } from "@/components/auth/auth-provider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";

import { BusinessOverviewReport } from "./business-overview-report";
import { CampaignsReport } from "./campaigns-report";
import { MyAffiliateLinksReport } from "./my-affiliate-links-report";

export function ReportsPage() {
  const { user, isLoading: isAuthLoading } = useAuth();

  if (isAuthLoading) {
    return <Skeleton className="h-64 rounded-lg" />;
  }

  if (!user) {
    return (
      <div className="py-16 text-center">
        <p className="text-muted-foreground">Você precisa estar logado para ver relatórios.</p>
      </div>
    );
  }

  const isAdmin = user.role === "ADMIN";

  return (
    <div>
      <h1 className="text-3xl font-semibold tracking-tight">Relatórios</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Acompanhe o desempenho dos seus links de afiliado{isAdmin ? " e da plataforma" : ""}
      </p>

      <Tabs defaultValue="mine" className="mt-6">
        <TabsList>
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
