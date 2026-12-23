"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getCampaignsOverview } from "@/lib/api";

import { BlockError } from "./block-error";
import { CARD } from "./card-styles";
import { useLoad } from "./use-load";

const MAX_CAMPAIGNS = 4;
const HREF = "/automations?tab=campaigns";

export function CampaignsOverview() {
  const t = useTranslations("Overview");
  const locale = useLocale();
  const { state, retry } = useLoad(getCampaignsOverview);
  const numbers = new Intl.NumberFormat(locale);

  let body;
  if (state.status === "loading") {
    body = <Skeleton className="h-40 w-full" />;
  } else if (state.status === "error") {
    body = <BlockError error={state.error} message={t("campaignsError")} onRetry={retry} />;
  } else if (state.data.length === 0) {
    body = (
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{t("campaignsEmpty")}</p>
        <Link href={HREF} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
          {t("createCampaign")}
        </Link>
      </div>
    );
  } else {
    body = (
      <>
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {state.data.slice(0, MAX_CAMPAIGNS).map((campaign) => (
            <li key={campaign.id}>
              <Card className={CARD}>
                <CardContent className="space-y-3 p-card">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="min-w-0 break-words font-semibold">{campaign.name}</h4>
                    <Badge variant="outline">{t(`status.${campaign.status}`)}</Badge>
                  </div>
                  <dl className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                    {[
                      { term: t("sent"), value: campaign.publications },
                      { term: t("failed"), value: campaign.failedPublications },
                      { term: t("clicks"), value: campaign.clicks },
                    ].map(({ term, value }) => (
                      <div key={term} className="flex gap-1">
                        <dt className="text-muted-foreground">{term}:</dt>
                        <dd className="font-medium">{numbers.format(value)}</dd>
                      </div>
                    ))}
                  </dl>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
        <Link
          href={HREF}
          className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
        >
          {t("viewCampaigns")}
        </Link>
      </>
    );
  }

  return (
    <section
      aria-labelledby="overview-campaigns"
      aria-busy={state.status === "loading"}
      className="space-y-3"
    >
      <h3 id="overview-campaigns" className="text-lg font-semibold">
        {t("campaigns")}
      </h3>
      {body}
    </section>
  );
}
