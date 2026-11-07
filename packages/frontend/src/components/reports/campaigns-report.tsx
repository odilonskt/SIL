"use client";

import { useEffect, useState } from "react";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";

import { ReportBodySkeleton } from "@/components/skeletons/page-skeletons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import api from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { getApiErrorMessage } from "@/lib/errors";

import type { CampaignsOverviewReport, CampaignStatus } from "./types";

const STATUS_LABEL: Record<CampaignStatus, string> = {
  DRAFT: "Rascunho",
  ACTIVE: "Ativa",
  PAUSED: "Pausada",
  FAILED: "Falhou",
  COMPLETED: "Concluída",
};

const STATUS_VARIANT: Record<CampaignStatus, "default" | "secondary" | "destructive" | "outline"> =
  {
    DRAFT: "secondary",
    ACTIVE: "default",
    PAUSED: "outline",
    FAILED: "destructive",
    COMPLETED: "outline",
  };

export function CampaignsReport() {
  const tLive = useTranslations("Live");
  const [report, setReport] = useState<CampaignsOverviewReport | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<CampaignsOverviewReport>("/analytics/campaigns")
      .then((response) => setReport(response.data))
      .catch((err) => setError(getApiErrorMessage(err, "Erro ao carregar o relatório")));
  }, []);

  const handleExport = () => {
    if (!report) {
      return;
    }
    downloadCsv(
      "desempenho-de-campanhas.csv",
      [
        { key: "name", label: "Campanha" },
        { key: "status", label: "Status" },
        { key: "publications", label: "Publicações" },
        { key: "failedPublications", label: "Falhas" },
        { key: "clicks", label: "Cliques" },
        { key: "ctr", label: "CTR" },
      ],
      report.campaigns.map((campaign) => ({
        name: campaign.name,
        status: STATUS_LABEL[campaign.status],
        publications: campaign.publications,
        failedPublications: campaign.failedPublications,
        clicks: campaign.clicks,
        ctr: campaign.ctr ?? "",
      })),
    );
  };

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  if (!report) {
    return (
      <>
        <LiveRegion>{tLive("loading")}</LiveRegion>
        <ReportBodySkeleton />
      </>
    );
  }

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-lg">Desempenho das automações</CardTitle>
        <Button
          variant="outline"
          size="sm"
          onClick={handleExport}
          disabled={report.campaigns.length === 0}
        >
          <Download className="mr-2 h-4 w-4" />
          Exportar CSV
        </Button>
      </CardHeader>
      <CardContent>
        {report.campaigns.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma automação criada ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="pb-2 pr-4 font-medium">Campanha</th>
                  <th className="pb-2 pr-4 font-medium">Status</th>
                  <th className="pb-2 pr-4 font-medium">Publicações</th>
                  <th className="pb-2 pr-4 font-medium">Falhas</th>
                  <th className="pb-2 pr-4 font-medium">Cliques</th>
                  <th className="pb-2 font-medium">CTR</th>
                </tr>
              </thead>
              <tbody>
                {report.campaigns.map((campaign) => (
                  <tr key={campaign.id} className="border-b border-border last:border-0">
                    <td className="py-2 pr-4">{campaign.name}</td>
                    <td className="py-2 pr-4">
                      <Badge variant={STATUS_VARIANT[campaign.status]}>
                        {STATUS_LABEL[campaign.status]}
                      </Badge>
                    </td>
                    <td className="py-2 pr-4">{campaign.publications}</td>
                    <td className="py-2 pr-4">{campaign.failedPublications}</td>
                    <td className="py-2 pr-4">{campaign.clicks}</td>
                    <td className="py-2">{campaign.ctr ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
