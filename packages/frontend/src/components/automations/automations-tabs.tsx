"use client";

import { useSearchParams } from "next/navigation";

import { Tabs } from "@/components/ui/tabs";

/** `?preset=` (ex.: vindo de Cupons) abre direto a aba Campanhas, onde ficam os templates. */
export function AutomationsTabs({ children }: { readonly children: React.ReactNode }) {
  const preset = useSearchParams()?.get("preset");
  return (
    <Tabs defaultValue={preset ? "campaigns" : "dashboard"} className="space-y-6">
      {children}
    </Tabs>
  );
}
