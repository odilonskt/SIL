"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { PLATFORM_LABEL, type SocialPlatform } from "@/components/automations/types";
import { formatPrice } from "@/components/products/product-format";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import type { ComposeResult } from "@/lib/api";
import { safeImageUrl } from "@/lib/image-url";

interface ComposePreviewProps {
  readonly result: ComposeResult;
  readonly onReset: () => void;
}

function platformName(platform: string): string {
  return PLATFORM_LABEL[platform as SocialPlatform] ?? platform;
}

/**
 * Resultado do compose: tudo vem da API (produto oficial, link e texto por canal). A tela não calcula preço,
 * desconto nem limite. Publicar e agendar ficam desabilitados até a issue #208; nada aqui publica.
 */
export function ComposePreview({ result, onReset }: ComposePreviewProps) {
  const t = useTranslations("Composer");
  const { product, affiliateLink, previews, warnings } = result;
  const image = safeImageUrl(product.imageUrl);

  return (
    <section aria-labelledby="compose-result-heading" className="space-y-6">
      <LiveRegion
        visible
        className="rounded-lg border border-border bg-muted px-4 py-3 text-sm text-foreground"
      >
        <p>{t("result.draftSaved")}</p>
        <p className="mt-1 text-muted-foreground">
          {t("result.generated", { count: previews.length })}
        </p>
      </LiveRegion>

      <Card>
        <CardHeader>
          <CardTitle id="compose-result-heading" className="text-lg">
            {t("result.productHeading")}
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 sm:flex-row">
          {image && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={image}
              alt={t("result.imageAlt")}
              className="h-32 w-32 shrink-0 rounded-lg border border-border object-cover"
            />
          )}
          <div className="min-w-0 space-y-2">
            <p className="break-words font-medium text-foreground">{product.title}</p>
            {typeof product.price === "number" ? (
              <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                <div>
                  <dt className="text-muted-foreground">{t("result.price")}</dt>
                  <dd className="font-semibold text-foreground">{formatPrice(product.price)}</dd>
                </div>
                {typeof product.originalPrice === "number" && (
                  <div>
                    <dt className="text-muted-foreground">{t("result.originalPrice")}</dt>
                    <dd className="text-foreground">{formatPrice(product.originalPrice)}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">{t("result.noPrice")}</p>
            )}
            <p className="break-all text-sm">
              <span className="text-muted-foreground">{t("result.affiliateLink")}: </span>
              <span className="text-foreground">{affiliateLink.shortUrl}</span>
            </p>
          </div>
        </CardContent>
      </Card>

      {warnings.length > 0 && (
        <Alert variant="warning">
          <p className="mb-1 font-medium">{t("result.warnings")}</p>
          <ul className="list-disc ps-5">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Alert>
      )}

      <div className="space-y-3">
        <h2 className="text-lg font-semibold text-foreground">{t("result.previewsHeading")}</h2>
        <ul className="space-y-3">
          {previews.map((preview) => (
            <li key={preview.connectionId}>
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base">
                    {t("result.channelPreview", { label: preview.label })}
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">{platformName(preview.platform)}</p>
                </CardHeader>
                <CardContent className="space-y-3">
                  <p className="whitespace-pre-wrap break-words rounded-md border border-border bg-muted p-3 text-sm text-foreground">
                    {preview.text}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("result.chars", { count: preview.charCount })}
                  </p>
                  {preview.warnings.length > 0 && (
                    <Alert variant="warning">
                      <ul className="list-disc ps-5">
                        {preview.warnings.map((warning) => (
                          <li key={warning}>{warning}</li>
                        ))}
                      </ul>
                    </Alert>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" disabled aria-describedby="compose-publish-help">
            {t("publish.now")}
            <span className="ms-2 text-xs font-normal">({t("publish.soon")})</span>
          </Button>
          <Button type="button" variant="outline" disabled aria-describedby="compose-publish-help">
            {t("publish.schedule")}
            <span className="ms-2 text-xs font-normal">({t("publish.soon")})</span>
          </Button>
          <Button type="button" variant="ghost" onClick={onReset}>
            {t("result.another")}
          </Button>
        </div>
        <p id="compose-publish-help" className="text-sm text-muted-foreground">
          {t("publish.help")}
        </p>
        <Link
          href="/automations"
          className="inline-block text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline"
        >
          {t("result.draftLink")}
        </Link>
      </div>
    </section>
  );
}
