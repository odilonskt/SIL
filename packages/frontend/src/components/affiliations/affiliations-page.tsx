"use client";

import { useCallback, useEffect, useState } from "react";

import { Store } from "lucide-react";
import { useTranslations } from "next-intl";

import { MARKETPLACE_LABEL } from "@/components/affiliate-links/types";
import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import {
  AffiliationsGridSkeleton,
  AffiliationsSkeleton,
} from "@/components/skeletons/page-skeletons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonRegion } from "@/components/ui/skeleton";
import {
  listMarketplaceProviders,
  listMarketplaceTags,
  testMarketplaceTag,
  type MarketplaceProvider,
  type MarketplaceTagSummary,
  type MarketplaceTagTestResult,
} from "@/lib/api";
import { getApiErrorStatus } from "@/lib/errors";

import { AffiliationCard } from "./affiliation-card";
import { AffiliationConfigDialog } from "./affiliation-config-dialog";
import { resolveAffiliationState } from "./affiliation-status";

const LABELS: Readonly<Record<string, string>> = MARKETPLACE_LABEL;

export function AffiliationsPage() {
  const t = useTranslations("Affiliations");
  const tState = useTranslations("ScreenStates");
  const { user, isLoading: isAuthLoading } = useAuth();
  const [providers, setProviders] = useState<MarketplaceProvider[] | null>(null);
  const [tags, setTags] = useState<MarketplaceTagSummary[]>([]);
  const [hasError, setHasError] = useState(false);
  const [tests, setTests] = useState<Record<string, MarketplaceTagTestResult>>({});
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const [testing, setTesting] = useState<string | null>(null);
  const [configuring, setConfiguring] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [loadedProviders, loadedTags] = await Promise.all([
        listMarketplaceProviders(),
        listMarketplaceTags(),
      ]);
      setProviders(loadedProviders);
      setTags(loadedTags);
      setHasError(false);
    } catch {
      setProviders((prev) => prev ?? []);
      setHasError(true);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void load();
    }
  }, [user, load]);

  const describeResult = useCallback(
    (result: MarketplaceTagTestResult): string => {
      if (result.status === "CONNECTED") {
        return t("feedback.connected");
      }
      if (result.status === "INVALID") {
        return t("feedback.invalid");
      }
      return result.verified ? t("feedback.pending") : t("feedback.unverifiable");
    },
    [t]
  );

  const runTest = async (marketplace: string) => {
    setTesting(marketplace);
    try {
      const result = await testMarketplaceTag(marketplace);
      setTests((prev) => ({ ...prev, [marketplace]: result }));
      setFeedback((prev) => ({ ...prev, [marketplace]: describeResult(result) }));
      await load();
    } catch (err) {
      const status = getApiErrorStatus(err);
      let message = t("feedback.testFailed");
      if (status === 429) {
        message = t("feedback.rateLimited");
      } else if (status === 400) {
        message = t("feedback.cannotVerifyNow");
      }
      setFeedback((prev) => ({ ...prev, [marketplace]: message }));
    } finally {
      setTesting(null);
    }
  };

  const handleSaved = (marketplace: string, result: MarketplaceTagTestResult | null) => {
    setConfiguring(null);
    // Regravar volta o servidor para PENDING: o teste anterior deixou de valer.
    setTests((prev) => {
      const next = { ...prev };
      if (result) {
        next[marketplace] = result;
      } else {
        delete next[marketplace];
      }
      return next;
    });
    setFeedback((prev) => ({
      ...prev,
      [marketplace]: result ? describeResult(result) : t("feedback.saved"),
    }));
    void load();
  };

  if (isAuthLoading) {
    return <AffiliationsSkeleton label={t("loading")} />;
  }
  if (!user) {
    return <SessionRequired message={t("sessionRequired")} />;
  }

  let body;
  if (providers === null) {
    body = (
      <SkeletonRegion label={t("loading")}>
        <AffiliationsGridSkeleton />
      </SkeletonRegion>
    );
  } else if (hasError && providers.length === 0) {
    body = (
      <LoadError message={t("errorLoad")} onRetry={() => void load()} retryLabel={t("retry")} />
    );
  } else if (providers.length === 0) {
    body = (
      <EmptyState
        icon={Store}
        title={tState("affiliationsTitle")}
        description={`${t("empty")} ${tState("affiliationsBody")}`}
        as="h2"
      />
    );
  } else {
    const tagByMarketplace = new Map(tags.map((tag) => [tag.marketplace, tag]));
    const active = providers.find((p) => p.marketplace === configuring);
    body = (
      <>
        {hasError && (
          <LoadError
            message={t("errorRefresh")}
            onRetry={() => void load()}
            retryLabel={t("retry")}
          />
        )}
        <ul className="stagger-in grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {providers.map((provider) => {
            const tag = tagByMarketplace.get(provider.marketplace);
            return (
              <li key={provider.marketplace}>
                <AffiliationCard
                  provider={provider}
                  name={LABELS[provider.marketplace] ?? provider.marketplace}
                  state={resolveAffiliationState(provider, tag, tests[provider.marketplace])}
                  isTesting={testing === provider.marketplace}
                  feedback={feedback[provider.marketplace] ?? null}
                  onConfigure={() => setConfiguring(provider.marketplace)}
                  onTest={() => void runTest(provider.marketplace)}
                />
              </li>
            );
          })}
        </ul>
        {active && (
          <AffiliationConfigDialog
            provider={active}
            marketplaceName={LABELS[active.marketplace] ?? active.marketplace}
            isConfigured={tagByMarketplace.has(active.marketplace)}
            onClose={() => setConfiguring(null)}
            onSaved={(result) => handleSaved(active.marketplace, result)}
          />
        )}
      </>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader description={t("subtitle")} />
      <Alert>
        <AlertDescription>{t("honestNote")}</AlertDescription>
      </Alert>
      {body}
    </div>
  );
}
