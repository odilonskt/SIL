"use client";

import { useSearchParams } from "next/navigation";

import { Tabs } from "@/components/ui/tabs";

/** `?preset=` (ex.: vindo de Cupons) ou `?tab=campaigns` (links para as conexões) abrem direto a aba Campanhas. */
export function AutomationsTabs({ children }: { readonly children: React.ReactNode }) {
  const params = useSearchParams();
  const openCampaigns = Boolean(params?.get("preset")) || params?.get("tab") === "campaigns";
  return (
    <Tabs defaultValue={openCampaigns ? "campaigns" : "dashboard"} className="space-y-6">
      {children}
    </Tabs>
  );
}
