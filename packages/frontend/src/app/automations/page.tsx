import { Suspense } from "react";

import { Metadata } from "next";

import { AutomationsPage } from "@/components/automations/automations-page";
import { CampaignTimeline } from "@/components/automations/campaign-timeline";
import { DynamicDashboard } from "@/components/automations/dynamic-dashboard";
import { Header } from "@/components/Header/page";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const metadata: Metadata = {
  title: "Automações | FeedBack Pro",
  description: "Configure a divulgação automática de links de afiliado no Telegram e WhatsApp",
};

export default function AutomationsRoutePage() {
  return (
    <div className="min-h-screen bg-background">
      <Header />
      <main className="container mx-auto px-4 py-8">
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">Automações</h1>
        <Tabs defaultValue="dashboard" className="space-y-6">
          <TabsList className="grid w-full max-w-2xl grid-cols-3 lg:w-auto">
            <TabsTrigger value="dashboard">Dashboard</TabsTrigger>
            <TabsTrigger value="timeline">Timeline</TabsTrigger>
            <TabsTrigger value="campaigns">Campanhas</TabsTrigger>
          </TabsList>

          <TabsContent value="dashboard" className="space-y-6">
            <Suspense fallback={<div className="h-96 bg-muted animate-pulse rounded-lg" />}>
              <DynamicDashboard />
            </Suspense>
          </TabsContent>

          <TabsContent value="timeline" className="space-y-6">
            <Suspense fallback={<div className="h-96 bg-muted animate-pulse rounded-lg" />}>
              <CampaignTimeline />
            </Suspense>
          </TabsContent>

          <TabsContent value="campaigns" className="space-y-6">
            <Suspense fallback={<div className="h-96 bg-muted animate-pulse rounded-lg" />}>
              <AutomationsPage />
            </Suspense>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
