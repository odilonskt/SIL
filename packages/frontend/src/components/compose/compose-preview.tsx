"use client";

import { useEffect, useRef } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { PLATFORM_LABEL, type SocialPlatform } from "@/components/automations/types";
import { formatPrice } from "@/components/products/product-format";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CopyButton } from "@/components/ui/copy-button";
import { LiveRegion } from "@/components/ui/live-region";
import type { ComposeInput, ComposeResult } from "@/lib/api";
import { safeImageUrl } from "@/lib/image-url";

import { ComposePublish } from "./compose-publish";

interface ComposePreviewProps {
  readonly result: ComposeResult;
  /** O mesmo pedido que gerou a prévia: publicar e agendar o reenviam com `mode`. */
  readonly input: ComposeInput;
  readonly onReset: () => void;
}

function platformName(platform: string): string {
  return PLATFORM_LABEL[platform as SocialPlatform] ?? platform;
}

/**
 * Resultado do compose: tudo vem da API (produto oficial, link e texto por canal). A tela não calcula preço,
 * desconto nem limite. Publicar e agendar reenviam o pedido com `mode` (#208); só depois da confirmação.
 */
export function ComposePreview({ result, input, onReset }: ComposePreviewProps) {
  const t = useTranslations("Composer");
  const { product, affiliateLink, previews, warnings } = result;
  // O que o post leva: o cartão, quando pedido, ou a foto da loja.
  const image = safeImageUrl(result.salesPost.imageUrl ?? product.imageUrl);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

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
        {result.template?.automatic && (
          <p className="mt-1 text-muted-foreground">
            {t("result.autoTemplate", { name: result.template.name })}
          </p>
        )}
      </LiveRegion>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle
                id="compose-result-heading"
                ref={headingRef}
                tabIndex={-1}
                className="text-lg focus-visible:outline-none"
              >
                {t("result.productHeading")}
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4 sm:flex-row">
              {image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={image}
                  alt={t("result.imageAlt")}
                  className={`${input.card ? "h-auto w-40 object-contain" : "h-32 w-32 object-cover"} shrink-0 self-start rounded-lg border border-border`}
                />
              )}
              <div className="min-w-0 space-y-2">
                <p className="break-words font-medium text-foreground">{product.title}</p>
                {typeof product.price === "number" ? (
                  <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                    <div>
                      <dt className="text-muted-foreground">{t("result.price")}</dt>
                      <dd className="font-semibold text-foreground">
                        {formatPrice(product.price)}
                      </dd>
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
                <CopyButton
                  value={affiliateLink.shortUrl}
                  label={t("result.copy")}
                  copiedText={t("result.copied")}
                  failedText={t("result.copyFailed")}
                />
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
        </div>

        <div className="min-w-0 space-y-4">
          <h2 className="text-lg font-semibold text-foreground">{t("result.previewsHeading")}</h2>
          <ul className="space-y-3">
            {previews.map((preview) => (
              <li key={preview.connectionId}>
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle as="h3" className="text-base">
                      {t("result.channelPreview", { label: preview.label })}
                    </CardTitle>
                    <p className="text-xs text-muted-foreground">
                      {platformName(preview.platform)}
                    </p>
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
      </div>

      <div className="space-y-4 border-t border-border pt-6">
        <ComposePublish
          input={input}
          channelLabels={previews.map((preview) => preview.label)}
          onReset={onReset}
        />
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
