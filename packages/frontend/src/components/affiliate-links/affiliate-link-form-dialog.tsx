"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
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
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";
import { MARKETPLACE_LABEL, SUPPORTED_MARKETPLACES, type MarketplaceTag, type ProductOption } from "./types";

const linkSchema = z.object({
  marketplace: z.enum(["MERCADO_LIVRE", "AMAZON"], {
    error: "Selecione um marketplace",
  }),
  productUrl: z.string().url("Informe uma URL válida"),
  productId: z.string().optional(),
});

type LinkFormData = z.infer<typeof linkSchema>;

interface AffiliateLinkFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tags: MarketplaceTag[];
  products: ProductOption[];
  onCreated: () => void;
}

export function AffiliateLinkFormDialog({
  open,
  onOpenChange,
  tags,
  products,
  onCreated,
}: AffiliateLinkFormDialogProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const configuredMarketplaces = SUPPORTED_MARKETPLACES.filter((mp) =>
    tags.some((tag) => tag.marketplace === mp),
  );

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<LinkFormData>({
    resolver: zodResolver(linkSchema),
    defaultValues: { marketplace: configuredMarketplaces[0] ?? "MERCADO_LIVRE", productUrl: "", productId: "" },
  });

  useEffect(() => {
    if (open) {
      setError("");
      reset({ marketplace: configuredMarketplaces[0] ?? "MERCADO_LIVRE", productUrl: "", productId: "" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, reset]);

  const onSubmit = async (data: LinkFormData) => {
    setIsSaving(true);
    setError("");

    try {
      await api.post("/affiliate-links", {
        marketplace: data.marketplace,
        productUrl: data.productUrl,
        productId: data.productId || undefined,
      });
      onCreated();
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
        </DialogHeader>

        {configuredMarketplaces.length === 0 ? (
          <Alert>
            <AlertDescription>
              Configure um ID de afiliado acima antes de gerar links.
            </AlertDescription>
          </Alert>
        ) : (
          <>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <div>
                <Label className="mb-2 block text-sm font-medium">Marketplace</Label>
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
                <Input
                  id="productUrl"
                  placeholder="https://..."
                  {...register("productUrl")}
                  disabled={isSaving}
                />
                {errors.productUrl && (
                  <p className="mt-1 text-sm text-destructive">{errors.productUrl.message}</p>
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
                      value={field.value || "none"}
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
