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

import type { DashboardReport } from "./types";

function formatCompact(value: number): string {
  return new Intl.NumberFormat("pt-BR", { notation: "compact" }).format(value);
}

export function BusinessOverviewReport() {
  const tLive = useTranslations("Live");
  const [report, setReport] = useState<DashboardReport | null>(null);
  const [error, setError] = useState("");

  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError("");
    api
      .get<DashboardReport>("/analytics/dashboard")
      .then((response) => setReport(response.data))
      .catch((err) => setError(getApiErrorMessage(err, "Erro ao carregar o relatório")));
  }, [attempt]);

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

  const { totals } = report;

  return (
    <div className="space-y-6">
      <div className="stagger-in grid grid-cols-2 gap-4 sm:grid-cols-3">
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
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 space-y-0">
          <CardTitle className="text-lg">Produtos em destaque</CardTitle>
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            disabled={report.topProducts.length === 0}
          >
            <Download className="me-2 h-4 w-4" aria-hidden="true" />
            Exportar CSV
          </Button>
        </CardHeader>
        <CardContent>
          {report.topProducts.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum produto com feedback ainda.</p>
          ) : (
            <div className="overflow-x-auto">
              <table role="table" className="table-stack w-full text-sm">
                <thead role="rowgroup">
                  <tr
                    role="row"
                    className="border-b border-border text-start text-muted-foreground"
                  >
                    <th role="columnheader" className="pb-2 pe-4 text-start font-medium">
                      Produto
                    </th>
                    <th role="columnheader" className="pb-2 pe-4 text-start font-medium">
                      Categoria
                    </th>
                    <th role="columnheader" className="pb-2 pe-4 text-start font-medium">
                      Feedbacks
                    </th>
                    <th role="columnheader" className="pb-2 text-start font-medium">
                      Visualizações
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {report.topProducts.map((product) => (
                    <tr
                      role="row"
                      key={product.id}
                      className="border-b border-border sm:last:border-0"
                    >
                      <td role="cell" data-label="Produto" className="py-2 pe-4">
                        {product.name}
                      </td>
                      <td role="cell" data-label="Categoria" className="py-2 pe-4">
                        {product.category?.name ?? "—"}
                      </td>
                      <td role="cell" data-label="Feedbacks" className="py-2 pe-4">
                        {product._count.feedbacks}
                      </td>
                      <td role="cell" data-label="Visualizações" className="py-2">
                        {product._count.views}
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
