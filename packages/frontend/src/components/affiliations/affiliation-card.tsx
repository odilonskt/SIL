"use client";

import { Store } from "lucide-react";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { MarketplaceProvider } from "@/lib/api";

import { getMarketplaceLogo, type AffiliationState } from "./affiliation-status";

const BADGE_VARIANT = {
  coming_soon: "secondary",
  not_configured: "outline",
  pending: "warning",
  unverifiable: "secondary",
  connected: "success",
  invalid: "destructive",
} as const;

interface AffiliationCardProps {
  readonly provider: MarketplaceProvider;
  readonly name: string;
  readonly state: AffiliationState;
  readonly isTesting: boolean;
  /** Mensagem do último teste/ação deste cartão (já traduzida). */
  readonly feedback: string | null;
  readonly onConfigure: () => void;
  readonly onTest: () => void;
}

export function AffiliationCard({
  provider,
  name,
  state,
  isTesting,
  feedback,
  onConfigure,
  onTest,
}: AffiliationCardProps) {
  const t = useTranslations("Affiliations");
  const logo = getMarketplaceLogo(provider.marketplace);
  const isComingSoon = state === "coming_soon";
  const isConfigured = state !== "coming_soon" && state !== "not_configured";

  return (
    <Card className={isComingSoon ? "h-full opacity-80" : "h-full"}>
      <CardContent className="flex h-full flex-col gap-4 pt-6">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-md border border-border bg-background p-1.5">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- logos estáticos em public/
              <img src={logo} alt="" className="max-h-full max-w-full object-contain" />
            ) : (
              <Store className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-base font-semibold">{name}</h3>
            {!isComingSoon && (
              <p className="text-sm text-muted-foreground">
                {t("card.requiredFields", { count: provider.requiredFieldCount })}
              </p>
            )}
          </div>
        </div>

        <div className="space-y-1">
          <Badge variant={BADGE_VARIANT[state]}>{t(`state.${state}`)}</Badge>
          <p className="text-sm text-muted-foreground">{t(`stateHint.${state}`)}</p>
        </div>

        {feedback && (
          <p role="status" className="text-sm text-foreground">
            {feedback}
          </p>
        )}

        {!isComingSoon && (
          <div className="mt-auto flex flex-wrap gap-2">
            <Button type="button" size="sm" onClick={onConfigure}>
              {isConfigured ? t("card.edit") : t("card.configure")}
              <span className="sr-only"> {name}</span>
            </Button>
            {isConfigured && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onTest}
                disabled={isTesting}
              >
                {isTesting ? t("card.testing") : t("card.test")}
                <span className="sr-only"> {name}</span>
              </Button>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
