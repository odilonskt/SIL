"use client";

import { useSearchParams } from "next/navigation";

import { Tabs } from "@/components/ui/tabs";

/** `?preset=` (ex.: vindo de Cupons) ou `?tab=campaigns` (links para as conexões) abrem direto a aba Campanhas. */
export function AutomationsTabs({ children }: { readonly children: React.ReactNode }) {
  const params = useSearchParams();
  const tab = params?.get("tab");
  const openCampaigns = Boolean(params?.get("preset")) || tab === "campaigns";
  const fallback = tab === "queue" ? "queue" : "dashboard";
  return (
    <Tabs defaultValue={openCampaigns ? "campaigns" : fallback} className="space-y-6">
      {children}
    </Tabs>
  );
}
