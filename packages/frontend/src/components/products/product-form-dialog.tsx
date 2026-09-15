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
import type { Category, Product } from "./types";

const positiveNumberString = z
  .string()
  .optional()
  .refine(
    (value) => !value || (!Number.isNaN(Number(value)) && Number(value) > 0),
    "Deve ser um número positivo",
  );

const productSchema = z.object({
  name: z.string().min(1, "Nome obrigatório").max(150, "Nome muito longo"),
  description: z.string().min(1, "Descrição obrigatória"),
  categoryId: z.string().min(1, "Selecione uma categoria"),
  price: positiveNumberString,
  originalPrice: positiveNumberString,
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
}: ProductFormDialogProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ProductFormData>({
    resolver: zodResolver(productSchema),
    defaultValues: { name: "", description: "", categoryId: "", price: "", originalPrice: "" },
  });

  useEffect(() => {
    if (open) {
      setError("");
      reset({
        name: product?.name ?? "",
        description: product?.description ?? "",
        categoryId: product?.categoryId ?? "",
        price: product?.price != null ? String(product.price) : "",
        originalPrice: product?.originalPrice != null ? String(product.originalPrice) : "",
      });
    }
  }, [open, product, reset]);

  const onSubmit = async (data: ProductFormData) => {
    setIsSaving(true);
    setError("");

    const payload = {
      name: data.name,
      description: data.description,
      categoryId: data.categoryId,
      price: data.price ? Number(data.price) : undefined,
      originalPrice: data.originalPrice ? Number(data.originalPrice) : undefined,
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{product ? "Editar produto" : "Novo produto"}</DialogTitle>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="name" className="mb-2 block text-sm font-medium">
              Nome
            </Label>
            <Input id="name" {...register("name")} disabled={isSaving} />
            {errors.name && (
              <p className="mt-1 text-sm text-destructive">{errors.name.message}</p>
            )}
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

          <div className="grid grid-cols-2 gap-4">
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
                <p className="mt-1 text-sm text-destructive">
                  {errors.originalPrice.message}
                </p>
              )}
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Salvando..." : product ? "Salvar alterações" : "Criar produto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
