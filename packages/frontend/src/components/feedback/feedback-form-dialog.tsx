"use client";

import { useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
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

import { StarRatingInput } from "./star-rating-input";
import type { Feedback, ProductOption } from "./types";

const feedbackSchema = z.object({
  productId: z.string().min(1, "Selecione um produto"),
  rating: z.number().min(1, "Escolha uma nota").max(5),
  comment: z.string().min(1, "Escreva um comentário").max(2000, "Comentário muito longo"),
});

type FeedbackFormData = z.infer<typeof feedbackSchema>;

interface FeedbackFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  products: ProductOption[];
  feedback: Feedback | null;
  onSaved: () => void;
}

export function FeedbackFormDialog({
  open,
  onOpenChange,
  products,
  feedback,
  onSaved,
}: Readonly<FeedbackFormDialogProps>) {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FeedbackFormData>({
    resolver: zodResolver(feedbackSchema),
    defaultValues: { productId: "", rating: 0, comment: "" },
  });

  useEffect(() => {
    if (open) {
      setError("");
      reset({
        productId: feedback?.productId ?? "",
        rating: feedback?.rating ?? 0,
        comment: feedback?.comment ?? "",
      });
    }
  }, [open, feedback, reset]);

  const onSubmit = async (data: FeedbackFormData) => {
    setIsSaving(true);
    setError("");
    try {
      if (feedback) {
        await api.patch(`/feedback/${feedback.id}`, {
          rating: data.rating,
          comment: data.comment,
        });
      } else {
        await api.post("/feedback", data);
      }
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao salvar o feedback"));
    } finally {
      setIsSaving(false);
    }
  };

  let submitLabel: string;
  if (isSaving) {
    submitLabel = "Salvando...";
  } else if (feedback) {
    submitLabel = "Salvar alterações";
  } else {
    submitLabel = "Enviar feedback";
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{feedback ? "Editar feedback" : "Novo feedback"}</DialogTitle>
          <DialogDescription className="sr-only">
            Avalie o produto e escreva seu comentário.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <form
          onSubmit={(e) => {
            void handleSubmit(onSubmit)(e);
          }}
          className="space-y-4"
          noValidate
        >
          <div>
            <Label className="mb-2 block text-sm font-medium">Produto</Label>
            <Controller
              name="productId"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={field.onChange}
                  disabled={isSaving || Boolean(feedback)}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione um produto" />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((product) => (
                      <SelectItem key={product.id} value={product.id}>
                        {product.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.productId && (
              <p className="mt-1 text-sm text-destructive">{errors.productId.message}</p>
            )}
          </div>

          <div>
            <Label className="mb-2 block text-sm font-medium">Nota</Label>
            <Controller
              name="rating"
              control={control}
              render={({ field }) => (
                <StarRatingInput
                  value={field.value}
                  onChange={field.onChange}
                  disabled={isSaving}
                />
              )}
            />
            {errors.rating && (
              <p className="mt-1 text-sm text-destructive">{errors.rating.message}</p>
            )}
          </div>

          <div>
            <Label htmlFor="comment" className="mb-2 block text-sm font-medium">
              Comentário
            </Label>
            <textarea
              id="comment"
              rows={4}
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              {...register("comment")}
              disabled={isSaving}
            />
            {errors.comment && (
              <p className="mt-1 text-sm text-destructive">{errors.comment.message}</p>
            )}
          </div>

          <DialogFooter>
            <Button type="submit" disabled={isSaving}>
              {submitLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
