import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { DashboardShell } from "@/components/layout/dashboard-shell";
import { McpPage } from "@/components/settings/mcp/mcp-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PageTitles");
  const tDesc = await getTranslations("PageDescriptions");
  return {
    title: `${t("mcp")} | SIL`,
    description: tDesc("mcp"),
  };
}

export default async function SettingsMcpPage() {
  const t = await getTranslations("PageTitles");
  return (
    <DashboardShell title={t("mcp")}>
      <McpPage />
    </DashboardShell>
  );
}
