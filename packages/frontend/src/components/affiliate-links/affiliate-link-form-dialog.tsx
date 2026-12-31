"use client";

import { useEffect, useRef, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { zapiApi } from "@/components/zapi/zapi-api";
import type { ZapiConnection } from "@/components/zapi/zapi-types";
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

const linkSchema = z.object({
  marketplace: z.enum(SUPPORTED_MARKETPLACES as [SupportedMarketplace, ...SupportedMarketplace[]], {
    error: "Selecione um marketplace",
  }),
  productUrl: z.url("Informe uma URL válida"),
  productId: z.string().optional(),
});

type LinkFormData = z.infer<typeof linkSchema>;

interface AffiliateLinkFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tags: MarketplaceTag[];
  products: ProductOption[];
  onCreated: () => void;
  /** Sem ID de afiliado: leva direto para a configuração (do #1020). */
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
  // Prévia e link criado valem só para a URL+loja com que foram obtidos.
  const previewKey = useRef("");
  const createdLink = useRef<{ key: string; id: string; shortUrl: string } | null>(null);
  const [groups, setGroups] = useState<ZapiConnection[]>([]);
  const [sendToGroup, setSendToGroup] = useState(true);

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
    resolver: zodResolver(linkSchema),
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
      previewKey.current = "";
      createdLink.current = null;
      setPreviewError("");
      setSendToGroup(true);
      zapiApi
        .listConnections()
        .then((list) => setGroups(list.filter((group) => group.isActive)))
        .catch(() => setGroups([]));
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
      previewKey.current = `${marketplace}|${productUrl}`;
      setPreview(response.data);
    } catch (err) {
      setPreviewError(getApiErrorMessage(err, "Não foi possível buscar os dados do produto"));
    } finally {
      setIsFetchingPreview(false);
    }
  };

  const onSubmit = async (data: LinkFormData) => {
    setIsSaving(true);
    setError("");

    try {
      const key = `${data.marketplace}|${data.productUrl}`;
      // O reuso do link salvo vale só para o mesmo pedido de criação inteiro (inclui o produto do catálogo).
      const creationKey = `${key}|${data.productId ?? ""}`;
      let link = createdLink.current?.key === creationKey ? createdLink.current : null;
      if (!link) {
        const { data: created } = await api.post<{ id: string; shortUrl: string }>(
          "/affiliate-links",
          {
            marketplace: data.marketplace,
            productUrl: data.productUrl,
            productId: data.productId === "" ? undefined : data.productId,
          }
        );
        link = { key: creationKey, ...created };
        createdLink.current = link;
        onCreated();
      }
      const group = groups[0];
      if (sendToGroup && group) {
        try {
          // Sem prévia buscada, busca agora: a mensagem leva título, preço e imagem. Falhou, vai só o link.
          const product =
            (previewKey.current === key ? preview : null) ??
            (await api
              .post<ProductPreview>("/marketplace/preview", {
                marketplace: data.marketplace,
                productUrl: data.productUrl,
              })
              .then((response) => response.data)
              .catch(() => null));
          // Mesmo caminho do envio manual: o backend aplica plano, limites anti-ban e a fila.
          await api.post("/automation/posts", {
            message: [
              product?.title,
              product?.price ? `Por ${formatCurrency(product.price, product.currency)}` : "",
              link.shortUrl,
            ]
              .filter(Boolean)
              .join("\n"),
            imageUrl: product?.imageUrl === "" ? undefined : product?.imageUrl,
            affiliateLinkId: link.id,
            connectionIds: [group.id],
          });
        } catch (err) {
          setError(
            `Link gerado, mas não foi enviado ao grupo: ${getApiErrorMessage(err, "erro ao enviar")}`
          );
          return;
        }
      }
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao gerar o link de afiliado"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Gerar link de afiliado</DialogTitle>
          <DialogDescription className="sr-only">
            Escolha o marketplace e o produto para gerar um link de afiliado.
          </DialogDescription>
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
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
              <div>
                <Label className="mb-2 block text-sm font-medium">
                  Marketplace (a loja do link colado tem prioridade)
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
                  URL do produto
                </Label>
                <div className="flex gap-2">
                  <Input
                    id="productUrl"
                    placeholder="https://..."
                    className="flex-1"
                    {...register("productUrl")}
                    disabled={isSaving}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSaving || isFetchingPreview || !productUrl}
                    onClick={() => void handleFetchPreview()}
                  >
                    <Search className="mr-2 h-4 w-4" />
                    {isFetchingPreview ? "Buscando..." : "Buscar dados"}
                  </Button>
                </div>
                {errors.productUrl && (
                  <p className="mt-1 text-sm text-destructive">{errors.productUrl.message}</p>
                )}

                {previewError && <p className="mt-2 text-sm text-destructive">{previewError}</p>}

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
                              <span className="ml-2 text-xs text-muted-foreground line-through">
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
                <Label className="mb-2 block text-sm font-medium">
                  Produto do catálogo (opcional)
                </Label>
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
                        <SelectValue placeholder="Nenhum" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Nenhum</SelectItem>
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

              {groups[0] && (
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="send-to-group"
                    checked={sendToGroup}
                    onCheckedChange={(checked) => setSendToGroup(checked === true)}
                    disabled={isSaving}
                  />
                  <Label htmlFor="send-to-group">
                    Enviar no grupo do WhatsApp ({groups[0].label})
                  </Label>
                </div>
              )}

              <DialogFooter>
                <Button type="submit" disabled={isSaving}>
                  {isSaving ? "Gerando..." : "Gerar link"}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
