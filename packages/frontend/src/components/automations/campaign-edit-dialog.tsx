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

import { APPROVAL_MODE_LABEL, type Campaign, type CampaignApprovalMode } from "./types";

const optionalPositiveNumber = z
  .string()
  .optional()
  .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) >= 0), "Deve ser um número válido");

const editSchema = z.object({
  name: z.string().min(1, "Dê um nome pra essa automação"),
  intervalMinutes: z
    .string()
    .refine((v) => !Number.isNaN(Number(v)) && Number(v) >= 5, "Mínimo de 5 minutos"),
  approvalMode: z.enum(["AUTOMATIC", "SEMI_AUTOMATIC", "MANUAL"]),
  minPrice: optionalPositiveNumber,
  maxPrice: optionalPositiveNumber,
  minDiscountPercent: optionalPositiveNumber,
  minRating: optionalPositiveNumber,
});

type EditFormData = z.infer<typeof editSchema>;

interface CampaignEditDialogProps {
  readonly campaign: Campaign | null;
  readonly onOpenChange: (open: boolean) => void;
  readonly onSaved: () => void;
}

export function CampaignEditDialog({ campaign, onOpenChange, onSaved }: CampaignEditDialogProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<EditFormData>({
    resolver: zodResolver(editSchema),
    defaultValues: { name: "", intervalMinutes: "60", approvalMode: "SEMI_AUTOMATIC" },
  });

  useEffect(() => {
    if (campaign) {
      setError("");
      reset({
        name: campaign.name,
        intervalMinutes: String(campaign.intervalMinutes),
        approvalMode: campaign.approvalMode,
        minPrice: campaign.minPrice != null ? String(campaign.minPrice) : "",
        maxPrice: campaign.maxPrice != null ? String(campaign.maxPrice) : "",
        minDiscountPercent:
          campaign.minDiscountPercent != null ? String(campaign.minDiscountPercent) : "",
        minRating: campaign.minRating != null ? String(campaign.minRating) : "",
      });
    }
  }, [campaign, reset]);

  const onSubmit = async (data: EditFormData) => {
    if (!campaign) {
      return;
    }
    setIsSaving(true);
    setError("");
    try {
      await api.put(`/campaigns/${campaign.id}`, {
        name: data.name,
        intervalMinutes: Number(data.intervalMinutes),
        approvalMode: data.approvalMode,
        minPrice: data.minPrice ? Number(data.minPrice) : undefined,
        maxPrice: data.maxPrice ? Number(data.maxPrice) : undefined,
        minDiscountPercent: data.minDiscountPercent ? Number(data.minDiscountPercent) : undefined,
        minRating: data.minRating ? Number(data.minRating) : undefined,
      });
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao salvar a automação"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={!!campaign} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Editar automação</DialogTitle>
          <DialogDescription className="sr-only">
            Altere as configurações desta automação e salve.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <p className="text-xs text-muted-foreground">
          Canal, template e produtos não podem ser alterados aqui — para trocá-los, crie uma nova
          automação.
        </p>

        <form
          onSubmit={(e) => {
            void handleSubmit(onSubmit)(e);
          }}
          className="space-y-4"
          noValidate
        >
          <div>
            <Label htmlFor="editName" className="mb-2 block text-sm font-medium">
              Nome
            </Label>
            <Input id="editName" {...register("name")} disabled={isSaving} />
            {errors.name && <p className="mt-1 text-sm text-destructive">{errors.name.message}</p>}
          </div>

          <div>
            <Label htmlFor="editIntervalMinutes" className="mb-2 block text-sm font-medium">
              Intervalo (minutos)
            </Label>
            <Input
              id="editIntervalMinutes"
              type="number"
              {...register("intervalMinutes")}
              disabled={isSaving}
            />
            {errors.intervalMinutes && (
              <p className="mt-1 text-sm text-destructive">{errors.intervalMinutes.message}</p>
            )}
          </div>

          <div>
            <Label className="mb-2 block text-sm font-medium">Modo de aprovação</Label>
            <Controller
              name="approvalMode"
              control={control}
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(v) => field.onChange(v)}
                  disabled={isSaving}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(APPROVAL_MODE_LABEL) as CampaignApprovalMode[]).map((mode) => (
                      <SelectItem key={mode} value={mode}>
                        {APPROVAL_MODE_LABEL[mode]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <details className="rounded-lg border border-border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              Filtros de oferta (opcional)
            </summary>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="editMinPrice" className="mb-2 block text-xs font-medium">
                  Preço mínimo
                </Label>
                <Input
                  id="editMinPrice"
                  type="number"
                  step="0.01"
                  {...register("minPrice")}
                  disabled={isSaving}
                />
              </div>
              <div>
                <Label htmlFor="editMaxPrice" className="mb-2 block text-xs font-medium">
                  Preço máximo
                </Label>
                <Input
                  id="editMaxPrice"
                  type="number"
                  step="0.01"
                  {...register("maxPrice")}
                  disabled={isSaving}
                />
              </div>
              <div>
                <Label htmlFor="editMinDiscountPercent" className="mb-2 block text-xs font-medium">
                  Desconto mínimo (%)
                </Label>
                <Input
                  id="editMinDiscountPercent"
                  type="number"
                  {...register("minDiscountPercent")}
                  disabled={isSaving}
                />
              </div>
              <div>
                <Label htmlFor="editMinRating" className="mb-2 block text-xs font-medium">
                  Nota mínima
                </Label>
                <Input
                  id="editMinRating"
                  type="number"
                  step="0.1"
                  {...register("minRating")}
                  disabled={isSaving}
                />
              </div>
            </div>
          </details>

          <DialogFooter>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? "Salvando..." : "Salvar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
