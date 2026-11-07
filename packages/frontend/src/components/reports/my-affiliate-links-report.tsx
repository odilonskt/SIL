"use client";

import { useEffect, useState } from "react";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";

import { ReportBodySkeleton } from "@/components/skeletons/page-skeletons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import api from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { getApiErrorMessage } from "@/lib/errors";

import type { AffiliateLinkReport } from "./types";

export function MyAffiliateLinksReport() {
  const tLive = useTranslations("Live");
  const [report, setReport] = useState<AffiliateLinkReport | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<AffiliateLinkReport>("/analytics/affiliate-links")
      .then((response) => setReport(response.data))
      .catch((err) => setError(getApiErrorMessage(err, "Erro ao carregar o relatório")));
  }, []);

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
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-lg">Seus links de afiliado</CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={report.links.length === 0}
          >
            <Download className="mr-2 h-4 w-4" />
            Exportar CSV
          </Button>
        </CardHeader>
        <CardContent>
          {report.links.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum link de afiliado gerado ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="pb-2 pr-4 font-medium">Marketplace</th>
                    <th className="pb-2 pr-4 font-medium">Produto</th>
                    <th className="pb-2 pr-4 font-medium">Cliques</th>
                    <th className="pb-2 font-medium">Criado em</th>
                  </tr>
                </thead>
                <tbody>
                  {report.links.map((link) => (
                    <tr key={link.id} className="border-b border-border last:border-0">
                      <td className="py-2 pr-4">{link.marketplace}</td>
                      <td className="py-2 pr-4">{link.product?.name ?? "—"}</td>
                      <td className="py-2 pr-4">{link.clicks}</td>
                      <td className="py-2 text-muted-foreground">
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
