"use client";

import { useEffect, useState } from "react";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";

import { ReportBodySkeleton } from "@/components/skeletons/page-skeletons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import api from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { getApiErrorMessage } from "@/lib/errors";

import type { AffiliateLinkReport } from "./types";

export function MyAffiliateLinksReport() {
  const tLive = useTranslations("Live");
  const [report, setReport] = useState<AffiliateLinkReport | null>(null);
  const [error, setError] = useState("");

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError("");
    api
      .get<AffiliateLinkReport>("/analytics/affiliate-links")
      .then((response) => setReport(response.data))
      .catch((err) => setError(getApiErrorMessage(err, "Erro ao carregar o relatório")));
  }, [attempt]);

  const handleExport = () => {
    if (!report) {
      return;
    }
    downloadCsv(
      "links-de-afiliado.csv",
      [
        { key: "marketplace", label: "Marketplace" },
        { key: "product", label: "Produto" },
        { key: "clicks", label: "Cliques" },
        { key: "createdAt", label: "Criado em" },
      ],
      report.links.map((link) => ({
        marketplace: link.marketplace,
        product: link.product?.name ?? "",
        clicks: link.clicks,
        createdAt: new Date(link.createdAt).toLocaleDateString("pt-BR"),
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
    <div className="space-y-6">
      <div className="stagger-in grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Links gerados
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{report.totalLinks}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Cliques totais
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{report.totalClicks}</CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-lg">Seus links de afiliado</CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={report.links.length === 0}
          >
            <Download className="me-2 h-4 w-4" aria-hidden="true" />
            Exportar CSV
          </Button>
        </CardHeader>
        <CardContent>
          {report.links.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum link de afiliado gerado ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table role="table" className="table-stack w-full text-sm">
                <thead role="rowgroup">
                  <tr
                    role="row"
                    className="border-b border-border text-start text-muted-foreground"
                  >
                    {["Marketplace", "Produto", "Cliques", "Criado em"].map((label) => (
                      <th
                        role="columnheader"
                        key={label}
                        className="pb-2 pe-4 text-start font-medium"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {report.links.map((link) => (
                    <tr
                      role="row"
                      key={link.id}
                      className="border-b border-border sm:last:border-0"
                    >
                      <td role="cell" data-label="Marketplace" className="py-2 pe-4">
                        {link.marketplace}
                      </td>
                      <td role="cell" data-label="Produto" className="py-2 pe-4">
                        {link.product?.name ?? "—"}
                      </td>
                      <td role="cell" data-label="Cliques" className="py-2 pe-4">
                        {link.clicks}
                      </td>
                      <td role="cell" data-label="Criado em" className="py-2 text-muted-foreground">
                        {new Date(link.createdAt).toLocaleDateString("pt-BR")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
