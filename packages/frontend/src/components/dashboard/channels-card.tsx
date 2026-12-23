"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { PLATFORM_LABEL } from "@/components/automations/types";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorStatus } from "@/lib/errors";
import { readSocialConnections, readZapiConnections } from "@/lib/shared-reads";

import { BlockError } from "./block-error";
import { CARD, CARD_CONTENT, CARD_HEADER } from "./card-styles";
import { useLoad } from "./use-load";

const SOCIAL_HREF = "/automations?tab=campaigns#connections";
const ZAPI_HREF = "/bots/whatsapp";

const loadChannels = () => Promise.allSettled([readSocialConnections(), readZapiConnections()]);

export function ChannelsCard() {
  const t = useTranslations("Overview");
  const { state, retry } = useLoad(loadChannels);

  let body;
  if (state.status !== "ready") {
    // loadChannels nunca rejeita (allSettled).
    body = <Skeleton className="h-28 w-full" />;
  } else {
    const [social, zapi] = state.data;
    const rows = [
      ...(social.status === "fulfilled" ? social.value : []).map((c) => ({
        id: c.id,
        name: `${PLATFORM_LABEL[c.platform]}: ${c.label}`,
        active: c.isActive,
        href: SOCIAL_HREF,
      })),
      ...(zapi.status === "fulfilled" ? zapi.value : []).map((c) => ({
        id: c.id,
        name: `${t("whatsappGroups")}: ${c.label}`,
        active: c.isActive,
        href: ZAPI_HREF,
      })),
    ];
    // 403 nos grupos = plano sem o recurso: não é erro deste bloco.
    const failed = [social, zapi].find(
      (r, i): r is PromiseRejectedResult =>
        r.status === "rejected" && !(i === 1 && getApiErrorStatus(r.reason) === 403)
    );
    body = (
      <>
        {failed && (
          <BlockError
            error={failed.reason as unknown}
            message={t("channelsError")}
            onRetry={retry}
          />
        )}
        {rows.length > 0 && (
          <ul className="divide-y divide-border">
            {rows.map((row) => (
              <li key={row.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="break-words">{row.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {t(row.active ? "configured" : "disabled")}
                  </p>
                </div>
                <Link
                  href={row.href}
                  className="inline-flex min-h-11 shrink-0 items-center text-sm underline underline-offset-4"
                >
                  {t("manage")} <span className="sr-only">{row.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {rows.length === 0 && !failed && (
          <p className="text-sm text-muted-foreground">{t("channelsEmpty")}</p>
        )}
        <Link
          href={SOCIAL_HREF}
          className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
        >
          {t("connect")}
        </Link>
      </>
    );
  }

  return (
    <Card className={CARD} aria-busy={state.status !== "ready"}>
      <CardHeader className={CARD_HEADER}>
        <CardTitle className="text-base">{t("channels")}</CardTitle>
      </CardHeader>
      <CardContent className={`${CARD_CONTENT} space-y-3`}>{body}</CardContent>
    </Card>
  );
}
