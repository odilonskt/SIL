"use client";

import { useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { Search } from "lucide-react";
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
  PREVIEW_MARKETPLACE_LABEL,
  type Category,
  type PreviewMarketplace,
  type Product,
  type ProductPreview,
} from "./types";

// AMAZON fica de fora: validateProductUrl dela sempre falha (Product
// Advertising API exige uma conta Associates aprovada que não temos), então
// oferecer a opção no seletor só levaria a um erro garantido.
const PREVIEW_MARKETPLACES: PreviewMarketplace[] = [
  "MERCADO_LIVRE",
  "EBAY",
  "ETSY",
  "ALIEXPRESS",
  "SHOPEE",
  "JD_COM",
  "RAKUTEN",
];

const positiveNumberString = z
  .string()
  .optional()
  .refine(
    (value) => !value || (!Number.isNaN(Number(value)) && Number(value) > 0),
    "Deve ser um número positivo"
  );

const productSchema = z.object({
  name: z.string().min(1, "Nome obrigatório").max(150, "Nome muito longo"),
  description: z.string().min(1, "Descrição obrigatória").max(2000, "Descrição muito longa"),
  categoryId: z.string().min(1, "Selecione uma categoria"),
  price: positiveNumberString,
  originalPrice: positiveNumberString,
  imageUrl: z
    .url("URL inválida")
    .refine((v) => v.startsWith("https://"), "A URL da imagem deve usar https")
    .optional()
    .or(z.literal("")),
});

type ProductFormData = z.infer<typeof productSchema>;

interface ProductFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: Category[];
  product: Product | null;
  onSaved: () => void;
}

export function ProductFormDialog({
  open,
  onOpenChange,
  categories,
  product,
  onSaved,
}: Readonly<ProductFormDialogProps>) {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [scanMarketplace, setScanMarketplace] = useState<PreviewMarketplace>("MERCADO_LIVRE");
  const [scanUrl, setScanUrl] = useState("");
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState("");

  const {
    register,
    control,
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ProductFormData>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      name: "",
      description: "",
      categoryId: "",
      price: "",
      originalPrice: "",
      imageUrl: "",
    },
  });

  useEffect(() => {
    if (open) {
      setError("");
      setScanError("");
      setScanUrl("");
      reset({
        name: product?.name ?? "",
        description: product?.description ?? "",
        categoryId: product?.categoryId ?? "",
        price: product?.price != null ? String(product.price) : "",
        originalPrice: product?.originalPrice != null ? String(product.originalPrice) : "",
        imageUrl: product?.imageUrl ?? "",
      });
    }
  }, [open, product, reset]);

  const handleScan = async () => {
    if (!scanUrl) {
      return;
    }
    setIsScanning(true);
    setScanError("");
    try {
      const response = await api.post<ProductPreview>("/marketplace/preview", {
        marketplace: scanMarketplace,
        productUrl: scanUrl,
      });
      const data = response.data;
      setValue("name", data.title, { shouldValidate: true });
      if (data.description) {
        setValue("description", data.description, { shouldValidate: true });
      }
      if (data.price !== undefined) {
        setValue("price", String(data.price), { shouldValidate: true });
      }
      if (data.originalPrice !== undefined) {
        setValue("originalPrice", String(data.originalPrice), { shouldValidate: true });
      }
      if (data.imageUrl) {
        setValue("imageUrl", data.imageUrl, { shouldValidate: true });
      }
    } catch (err) {
      setScanError(getApiErrorMessage(err, "Não foi possível buscar os dados do produto"));
    } finally {
      setIsScanning(false);
    }
  };

  const onSubmit = async (data: ProductFormData) => {
    setIsSaving(true);
    setError("");

    const payload = {
      name: data.name,
      description: data.description,
      categoryId: data.categoryId,
      price: data.price ? Number(data.price) : undefined,
      originalPrice: data.originalPrice ? Number(data.originalPrice) : undefined,
      imageUrl: data.imageUrl === "" ? undefined : data.imageUrl,
    };

    try {
      if (product) {
        await api.put(`/products/${product.id}`, payload);
      } else {
        await api.post("/products", payload);
      }
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao salvar o produto"));
    } finally {
      setIsSaving(false);
    }
  };

  const getSubmitLabel = () => {
    if (isSaving) {
      return "Salvando...";
    }
    return product ? "Salvar alterações" : "Criar produto";
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{product ? "Editar produto" : "Novo produto"}</DialogTitle>
          <DialogDescription className="sr-only">
            Preencha os dados do produto e salve.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="space-y-2 rounded-lg border border-border p-3">
          <Label className="block text-sm font-medium">
            Preencher a partir de uma URL de produto
          </Label>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Select
              value={scanMarketplace}
              onValueChange={(v) => setScanMarketplace(v as PreviewMarketplace)}
              disabled={isScanning || isSaving}
            >
              <SelectTrigger className="sm:w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PREVIEW_MARKETPLACES.map((mp) => (
                  <SelectItem key={mp} value={mp}>
                    {PREVIEW_MARKETPLACE_LABEL[mp]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              placeholder="https://..."
              value={scanUrl}
              onChange={(e) => setScanUrl(e.target.value)}
              disabled={isScanning || isSaving}
              className="flex-1"
            />
            <Button
              type="button"
              variant="outline"
              disabled={isScanning || isSaving || !scanUrl}
              onClick={() => void handleScan()}
            >
              <Search className="mr-2 h-4 w-4" />
              {isScanning ? "Buscando..." : "Buscar"}
            </Button>
          </div>
          {scanError && <p className="text-sm text-destructive">{scanError}</p>}
          <p className="text-xs text-muted-foreground">
            Busca dados reais na API oficial do marketplace (nunca inventa preço, desconto ou
            descrição). Amazon, AliExpress, Shopee e outros ainda não têm integração disponível.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="name" className="mb-2 block text-sm font-medium">
              Nome
            </Label>
            <Input id="name" {...register("name")} disabled={isSaving} />
            {errors.name && <p className="mt-1 text-sm text-destructive">{errors.name.message}</p>}
          </div>

          <div>
            <Label htmlFor="description" className="mb-2 block text-sm font-medium">
              Descrição
            </Label>
            <textarea
              id="description"
              rows={3}
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              {...register("description")}
              disabled={isSaving}
            />
            {errors.description && (
              <p className="mt-1 text-sm text-destructive">{errors.description.message}</p>
            )}
          </div>

          <div>
            <Label htmlFor="categoryId" className="mb-2 block text-sm font-medium">
              Categoria
            </Label>
            <Controller
              name="categoryId"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} disabled={isSaving}>
                  <SelectTrigger id="categoryId">
                    <SelectValue placeholder="Selecione uma categoria" />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((category) => (
                      <SelectItem key={category.id} value={category.id}>
                        {category.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.categoryId && (
              <p className="mt-1 text-sm text-destructive">{errors.categoryId.message}</p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="price" className="mb-2 block text-sm font-medium">
                Preço (opcional)
              </Label>
              <Input
                id="price"
                type="number"
                step="0.01"
                min="0"
                {...register("price")}
                disabled={isSaving}
              />
              {errors.price && (
                <p className="mt-1 text-sm text-destructive">{errors.price.message}</p>
              )}
            </div>
            <div>
              <Label htmlFor="originalPrice" className="mb-2 block text-sm font-medium">
                Preço original (opcional)
              </Label>
              <Input
                id="originalPrice"
                type="number"
                step="0.01"
                min="0"
                {...register("originalPrice")}
                disabled={isSaving}
              />
              {errors.originalPrice && (
                <p className="mt-1 text-sm text-destructive">{errors.originalPrice.message}</p>
              )}
            </div>
          </div>

          <div>
            <Label htmlFor="imageUrl" className="mb-2 block text-sm font-medium">
              URL da imagem (opcional)
            </Label>
            <div className="flex items-center gap-3">
              {safeImageUrl(watch("imageUrl")) && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={safeImageUrl(watch("imageUrl"))}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-md object-cover"
                />
              )}
              <Input
                id="imageUrl"
                placeholder="https://..."
                className="flex-1"
                {...register("imageUrl")}
                disabled={isSaving}
              />
            </div>
            {errors.imageUrl && (
              <p className="mt-1 text-sm text-destructive">{errors.imageUrl.message}</p>
            )}
          </div>

          <DialogFooter>
            <Button type="submit" disabled={isSaving}>
              {getSubmitLabel()}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
