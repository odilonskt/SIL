"use client";

import { useEffect, useState } from "react";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";

import { ReportBodySkeleton } from "@/components/skeletons/page-skeletons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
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

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError("");
    api
      .get<CampaignsOverviewReport>("/analytics/campaigns")
      .then((response) => setReport(response.data))
      .catch((err) => setError(getApiErrorMessage(err, "Erro ao carregar o relatório")));
  }, [attempt]);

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
      }))
    );
  };

  if (error) {
    return <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} />;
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
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
        <CardTitle className="text-lg">Desempenho das automações</CardTitle>
        <Button
          variant="outline"
          size="sm"
          onClick={handleExport}
          disabled={report.campaigns.length === 0}
        >
          <Download className="me-2 h-4 w-4" aria-hidden="true" />
          Exportar CSV
        </Button>
      </CardHeader>
      <CardContent>
        {report.campaigns.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma automação criada ainda.</p>
        ) : (
          <div className="overflow-x-auto">
            <table role="table" className="table-stack w-full text-sm">
              <thead role="rowgroup">
                <tr role="row" className="border-b border-border text-start text-muted-foreground">
                  {["Campanha", "Status", "Publicações", "Falhas", "Cliques", "CTR"].map(
                    (label) => (
                      <th
                        role="columnheader"
                        key={label}
                        className="pb-2 pe-4 text-start font-medium"
                      >
                        {label}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody role="rowgroup">
                {report.campaigns.map((campaign) => (
                  <tr
                    role="row"
                    key={campaign.id}
                    className="border-b border-border sm:last:border-0"
                  >
                    <td role="cell" data-label="Campanha" className="py-2 pe-4">
                      {campaign.name}
                    </td>
                    <td role="cell" data-label="Status" className="py-2 pe-4">
                      <Badge variant={STATUS_VARIANT[campaign.status]}>
                        {STATUS_LABEL[campaign.status]}
                      </Badge>
                    </td>
                    <td role="cell" data-label="Publicações" className="py-2 pe-4">
                      {campaign.publications}
                    </td>
                    <td role="cell" data-label="Falhas" className="py-2 pe-4">
                      {campaign.failedPublications}
                    </td>
                    <td role="cell" data-label="Cliques" className="py-2 pe-4">
                      {campaign.clicks}
                    </td>
                    <td role="cell" data-label="CTR" className="py-2">
                      {campaign.ctr ?? "—"}
                    </td>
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
