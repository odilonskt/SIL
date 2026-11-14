import { Metadata } from "next";

import { ChannelAnalyticsView } from "@/components/analytics/channel-analytics-view";
import { DashboardShell } from "@/components/layout/dashboard-shell";

export const metadata: Metadata = {
  title: "Análises | SIL",
  description: "De onde vêm os cliques dos seus links, por canal, público e horário",
};

export default function AnalyticsRoutePage(): React.JSX.Element {
  return (
    <DashboardShell title="Análises">
      <ChannelAnalyticsView />
    </DashboardShell>
  );
}
