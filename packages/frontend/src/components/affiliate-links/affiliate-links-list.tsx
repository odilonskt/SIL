"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { AlertTriangle, Copy, Link2, MousePointerClick, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { IntegrationFlowDiagram } from "@/components/home/integration-flow-diagram";
import { AffiliateLinksSkeleton } from "@/components/skeletons/page-skeletons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonList } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { AffiliateLinkFormDialog } from "./affiliate-link-form-dialog";
import { MarketplaceTagsCard } from "./marketplace-tags-card";
import {
  MARKETPLACE_LABEL,
  type AffiliateLink,
  type AffiliateLinkAnalytics,
  type MarketplaceTag,
  type ProductOption,
} from "./types";

export function AffiliateLinksList() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const tLive = useTranslations("Live");
  const t = useTranslations("AffiliateLinks");
  const tStates = useTranslations("States");
  const format = useFormatter();
  const credentialsRef = useRef<HTMLDivElement>(null);

  const [tags, setTags] = useState<MarketplaceTag[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [links, setLinks] = useState<AffiliateLink[]>([]);
  const [analytics, setAnalytics] = useState<AffiliateLinkAnalytics | null>(null);
  const [isLoadingLinks, setIsLoadingLinks] = useState(true);
  const [error, setError] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [isLoadingTags, setIsLoadingTags] = useState(true);

  const loadTags = useCallback(async () => {
    try {
      const response = await api.get<MarketplaceTag[]>("/marketplace-tags");
      setTags(response.data);
    } catch {
      // Fica vazio — o form de link vai orientar a configurar o ID de afiliado.
    } finally {
      setIsLoadingTags(false);
    }
  }, []);

  const loadLinks = useCallback(async () => {
    setIsLoadingLinks(true);
    setError("");
    try {
      const [linksResponse, analyticsResponse] = await Promise.all([
        api.get<AffiliateLink[]>("/affiliate-links"),
        api.get<AffiliateLinkAnalytics>("/analytics/affiliate-links"),
      ]);
      setLinks(linksResponse.data);
      setAnalytics(analyticsResponse.data);
    } catch (err) {
      setError(getApiErrorMessage(err, t("loadFailed")));
    } finally {
      setIsLoadingLinks(false);
    }
  }, []);

  useEffect(() => {
    if (!user) {
      return;
    }
    void loadTags();
    void loadLinks();
    api
      .get<{ products: ProductOption[] }>("/products", { params: { limit: 50 } })
      .then((response) => setProducts(response.data.products))
      .catch(() => {
        // Select de produto fica vazio — link ainda pode ser gerado sem vincular a um produto.
      });
  }, [user, loadTags, loadLinks]);

  const clicksById = new Map(analytics?.links.map((entry) => [entry.id, entry.clicks]) ?? []);

  const handleCopy = async (link: AffiliateLink) => {
    try {
      await navigator.clipboard.writeText(link.shortUrl);
      setCopyError(null);
      setCopiedId(link.id);
      setTimeout(() => setCopiedId((current) => (current === link.id ? null : current)), 2000);
    } catch {
      setCopiedId(null);
      setCopyError(link.id);
      setTimeout(() => setCopyError((current) => (current === link.id ? null : current)), 3000);
    }
  };

  if (isAuthLoading) {
    return <AffiliateLinksSkeleton />;
  }

  if (!user) {
    return <SessionRequired message={t("sessionRequired")} />;
  }

  const renderLinksSection = (): React.JSX.Element => {
    if (isLoadingLinks) {
      return <SkeletonList count={3} action />;
    }
    if (links.length === 0) {
      if (error) {
        return <></>;
      }
      return (
        <EmptyState
          icon={Link2}
          as="h2"
          title={t("emptyTitle")}
          description={t("emptyBody")}
          action={
            <Button variant="outline" onClick={() => setIsFormOpen(true)}>
              <Plus className="me-2 h-4 w-4" aria-hidden="true" />
              {t("emptyCta")}
            </Button>
          }
        />
      );
    }
    return (
      <ul className="space-y-3">
        {links.map((link) => (
          <li key={link.id}>
            <Card>
              <CardContent className="flex flex-col gap-2 pt-6 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{MARKETPLACE_LABEL[link.marketplace]}</Badge>
                    <span className="flex items-center gap-1 text-xs text-muted-foreground">
                      <MousePointerClick className="h-3.5 w-3.5" aria-hidden="true" />
                      {t("clicks", { count: clicksById.get(link.id) ?? 0 })}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-sm text-muted-foreground" title={link.input}>
                    {link.input}
                  </p>
                  <p className="mt-1 truncate text-sm font-medium" title={link.shortUrl}>
                    {link.shortUrl}
                  </p>
                  {copyError === link.id && (
                    <p className="mt-1 text-xs text-destructive">{t("copyFailed")}</p>
                  )}
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  onClick={() => {
                    void handleCopy(link);
                  }}
                >
                  <Copy className="me-2 h-3.5 w-3.5" />
                  {copiedId === link.id ? t("copied") : t("copy")}
                </Button>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div>
      <PageHeader
        description={t("subtitle")}
        action={
          <Button onClick={() => setIsFormOpen(true)}>
            <Plus className="me-2 h-4 w-4" aria-hidden="true" />
            {t("generate")}
          </Button>
        }
      />

      <div className="mt-6">
        <IntegrationFlowDiagram />
      </div>

      {!isLoadingTags && tags.length === 0 && (
        <div className="mt-4 flex items-start gap-3 rounded-lg border border-warning/50 bg-warning/10 px-4 py-3 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{t("noTagWarning")}</p>
        </div>
      )}

      {analytics && (
        <div className="stagger-in mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("totalLinks")}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold">
              {format.number(analytics.totalLinks)}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">
                {t("totalClicks")}
              </CardTitle>
            </CardHeader>
            <CardContent className="text-2xl font-bold">
              {format.number(analytics.totalClicks)}
            </CardContent>
          </Card>
        </div>
      )}

      <div ref={credentialsRef} id="affiliate-credentials" tabIndex={-1} className="mt-6">
        <MarketplaceTagsCard
          tags={tags}
          onSaved={() => {
            void loadTags();
          }}
        />
      </div>

      {error && (
        <div className="mt-4">
          <LoadError
            message={error}
            onRetry={() => void loadLinks()}
            retryLabel={tStates("retry")}
          />
        </div>
      )}

      <LiveRegion>
        {isLoadingLinks ? tLive("loading") : tLive("results", { count: links.length })}
      </LiveRegion>

      <div className="mt-6" aria-busy={isLoadingLinks}>
        {renderLinksSection()}
      </div>

      <AffiliateLinkFormDialog
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        tags={tags}
        products={products}
        onConfigureCredentials={() => {
          // Espera o diálogo fechar e devolver o foco antes de levar o foco às credenciais.
          setTimeout(() => {
            credentialsRef.current?.scrollIntoView({ block: "start" });
            credentialsRef.current?.focus();
          }, 100);
        }}
        onCreated={() => {
          void loadLinks();
        }}
      />
    </div>
  );
}
