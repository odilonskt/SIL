"use client";

import { useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { safeImageUrl } from "@/lib/image-url";

import {
  MARKETPLACE_LABEL,
  SUPPORTED_MARKETPLACES,
  type MarketplaceTag,
  type ProductOption,
  type ProductPreview,
  type SupportedMarketplace,
} from "./types";

function formatCurrency(value: number, currency?: string): string {
  try {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: currency ?? "BRL",
    }).format(value);
  } catch {
    // value is a required `number`, never null/undefined here — this only
    // catches an invalid `currency` code from Intl.NumberFormat.

    return value.toFixed(2);
  }
}

type Translate = ReturnType<typeof useTranslations<"AffiliateLinks">>;

const makeLinkSchema = (t: Translate) =>
  z.object({
    marketplace: z.enum(
      SUPPORTED_MARKETPLACES as [SupportedMarketplace, ...SupportedMarketplace[]],
      { error: t("dialog.marketplaceRequired") }
    ),
    // Só http(s) e até 2048 caracteres: o mesmo que a API aceita (`z.url` sozinho deixa passar javascript: e ftp:).
    productUrl: z
      .string()
      .max(2048, t("dialog.urlInvalid"))
      .pipe(z.url({ protocol: /^https?$/, error: t("dialog.urlInvalid") })),
    productId: z.string().optional(),
  });

type LinkFormData = z.infer<ReturnType<typeof makeLinkSchema>>;

interface AffiliateLinkFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tags: MarketplaceTag[];
  products: ProductOption[];
  onCreated: () => void;
  /** Leva o usuário até onde se cadastra o ID de afiliado (a página fecha este diálogo). */
  onConfigureCredentials?: () => void;
}

export function AffiliateLinkFormDialog({
  open,
  onOpenChange,
  tags,
  products,
  onCreated,
  onConfigureCredentials,
}: Readonly<AffiliateLinkFormDialogProps>) {
  const t = useTranslations("AffiliateLinks");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<ProductPreview | null>(null);
  const [isFetchingPreview, setIsFetchingPreview] = useState(false);
  const [previewError, setPreviewError] = useState("");

  const configuredMarketplaces = SUPPORTED_MARKETPLACES.filter((mp) =>
    tags.some((tag) => tag.marketplace === mp)
  );

  const {
    register,
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<LinkFormData>({
    resolver: zodResolver(makeLinkSchema(t)),
    defaultValues: {
      marketplace: configuredMarketplaces[0] ?? "MERCADO_LIVRE",
      productUrl: "",
      productId: "",
    },
  });

  useEffect(() => {
    if (open) {
      setError("");
      setPreview(null);
      setPreviewError("");
      reset({
        marketplace: configuredMarketplaces[0] ?? "MERCADO_LIVRE",
        productUrl: "",
        productId: "",
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reset]);

  const marketplace = watch("marketplace");
  const productUrl = watch("productUrl");

  const handleFetchPreview = async () => {
    setIsFetchingPreview(true);
    setPreviewError("");
    setPreview(null);
    try {
      const response = await api.post<ProductPreview>("/marketplace/preview", {
        marketplace,
        productUrl,
      });
      setPreview(response.data);
    } catch (err) {
      setPreviewError(getApiErrorMessage(err, t("dialog.previewFailed")));
    } finally {
      setIsFetchingPreview(false);
    }
  };

  const onSubmit = async (data: LinkFormData) => {
    setIsSaving(true);
    setError("");

    try {
      await api.post("/affiliate-links", {
        marketplace: data.marketplace,
        productUrl: data.productUrl,
        productId: data.productId === "" ? undefined : data.productId,
      });
      onCreated();
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err, t("dialog.createFailed")));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("dialog.title")}</DialogTitle>
          <DialogDescription className="sr-only">{t("dialog.description")}</DialogDescription>
        </DialogHeader>

        {configuredMarketplaces.length === 0 ? (
          <Alert>
            <AlertDescription className="space-y-2">
              <p>{t("dialog.noTag")}</p>
              {onConfigureCredentials && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onOpenChange(false);
                    onConfigureCredentials();
                  }}
                >
                  {t("dialog.noTagCta")}
                </Button>
              )}
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {error && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
              <div>
                <Label className="mb-2 block text-sm font-medium">
                  {t("dialog.marketplaceLabel")}
                </Label>
                <Controller
                  name="marketplace"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange} disabled={isSaving}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {configuredMarketplaces.map((mp) => (
                          <SelectItem key={mp} value={mp}>
                            {MARKETPLACE_LABEL[mp]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                {errors.marketplace && (
                  <p className="mt-1 text-sm text-destructive">{errors.marketplace.message}</p>
                )}
              </div>

              <div>
                <Label htmlFor="productUrl" className="mb-2 block text-sm font-medium">
                  {t("dialog.urlLabel")}
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="productUrl"
                    placeholder="https://..."
                    className="flex-1"
                    {...register("productUrl")}
                    aria-invalid={errors.productUrl || previewError ? true : undefined}
                    aria-describedby={
                      [errors.productUrl && "productUrl-error", previewError && "preview-error"]
                        .filter(Boolean)
                        .join(" ") || undefined
                    }
                    disabled={isSaving}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSaving || isFetchingPreview || !productUrl}
                    onClick={() => void handleFetchPreview()}
                  >
                    <Search className="me-2 h-4 w-4" />
                    {isFetchingPreview ? t("dialog.fetching") : t("dialog.fetch")}
                  </Button>
                </div>
                {errors.productUrl && (
                  <p id="productUrl-error" role="alert" className="mt-1 text-sm text-destructive">
                    {errors.productUrl.message}
                  </p>
                )}

                {previewError && (
                  <p id="preview-error" role="alert" className="mt-2 text-sm text-destructive">
                    {previewError}
                  </p>
                )}

                {preview && (
                  <div className="mt-3 flex gap-3 rounded-lg border border-border p-3">
                    {safeImageUrl(preview.imageUrl) && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={safeImageUrl(preview.imageUrl)}
                        alt={preview.title}
                        referrerPolicy="no-referrer"
                        className="h-16 w-16 shrink-0 rounded-md object-cover"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="line-clamp-2 text-sm font-medium">{preview.title}</p>
                      {preview.price !== undefined && (
                        <p className="mt-1 text-sm">
                          <span className="font-semibold text-foreground">
                            {formatCurrency(preview.price, preview.currency)}
                          </span>
                          {preview.originalPrice !== undefined &&
                            preview.originalPrice > preview.price && (
                              <span className="ms-2 text-xs text-muted-foreground line-through">
                                {formatCurrency(preview.originalPrice, preview.currency)}
                              </span>
                            )}
                        </p>
                      )}
                      {preview.description && (
                        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                          {preview.description}
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div>
                <Label className="mb-2 block text-sm font-medium">{t("dialog.catalogLabel")}</Label>
                <Controller
                  name="productId"
                  control={control}
                  render={({ field }) => (
                    <Select
                      value={field.value ?? "none"}
                      onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
                      disabled={isSaving}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder={t("dialog.none")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">{t("dialog.none")}</SelectItem>
                        {products.map((product) => (
                          <SelectItem key={product.id} value={product.id}>
                            {product.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <DialogFooter>
                <Button type="submit" disabled={isSaving}>
                  {isSaving ? t("dialog.generating") : t("dialog.generate")}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
