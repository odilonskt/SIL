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

import type { DashboardReport } from "./types";

function formatCompact(value: number): string {
  return new Intl.NumberFormat("pt-BR", { notation: "compact" }).format(value);
}

export function BusinessOverviewReport() {
  const tLive = useTranslations("Live");
  const [report, setReport] = useState<DashboardReport | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<DashboardReport>("/analytics/dashboard")
      .then((response) => setReport(response.data))
      .catch((err) => setError(getApiErrorMessage(err, "Erro ao carregar o relatório")));
  }, []);

  const handleExport = () => {
    if (!report) {
      return;
    }
    downloadCsv(
      "produtos-em-destaque.csv",
      [
        { key: "name", label: "Produto" },
        { key: "category", label: "Categoria" },
        { key: "feedbacks", label: "Feedbacks" },
        { key: "views", label: "Visualizações" },
      ],
      report.topProducts.map((product) => ({
        name: product.name,
        category: product.category?.name ?? "",
        feedbacks: product._count.feedbacks,
        views: product._count.views,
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

  const { totals } = report;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Usuários</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{formatCompact(totals.users)}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Produtos</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{formatCompact(totals.products)}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Feedbacks</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {formatCompact(totals.feedbacks)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Visualizações
            </CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{formatCompact(totals.views)}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Likes</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">{formatCompact(totals.likes)}</CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Nota média</CardTitle>
          </CardHeader>
          <CardContent className="text-2xl font-bold">
            {totals.averageRating !== null ? `${totals.averageRating.toFixed(1)} / 5` : "—"}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between space-y-0">
          <CardTitle className="text-lg">Produtos em destaque</CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={report.topProducts.length === 0}
          >
            <Download className="mr-2 h-4 w-4" />
            Exportar CSV
          </Button>
        </CardHeader>
        <CardContent>
          {report.topProducts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum produto com feedback ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-muted-foreground">
                    <th className="pb-2 pr-4 font-medium">Produto</th>
                    <th className="pb-2 pr-4 font-medium">Categoria</th>
                    <th className="pb-2 pr-4 font-medium">Feedbacks</th>
                    <th className="pb-2 font-medium">Visualizações</th>
                  </tr>
                </thead>
                <tbody>
                  {report.topProducts.map((product) => (
                    <tr key={product.id} className="border-b border-border last:border-0">
                      <td className="py-2 pr-4">{product.name}</td>
                      <td className="py-2 pr-4">{product.category?.name ?? "—"}</td>
                      <td className="py-2 pr-4">{product._count.feedbacks}</td>
                      <td className="py-2">{product._count.views}</td>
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
