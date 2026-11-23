"use client";

import { useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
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
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import type { ContentTemplate, ProductOption } from "./types";

const KNOWN_PLACEHOLDERS = [
  "productName",
  "productDescription",
  "price",
  "originalPrice",
  "discountPercent",
  "marketplace",
  "link",
] as const;

function getSubmitLabel(isSaving: boolean, isEditing: boolean): string {
  if (isSaving) {
    return "Salvando...";
  }
  return isEditing ? "Salvar alterações" : "Salvar template";
}

interface ContentTemplatePreset {
  id: string;
  name: string;
  body: string;
}

const templateSchema = z.object({
  name: z.string().min(1, "Nome obrigatório"),
  body: z.string().min(1, "Escreva o texto do template"),
});

type TemplateFormData = z.infer<typeof templateSchema>;

function renderPreview(body: string, product: ProductOption | undefined): string {
  const facts: Record<string, string> = {
    productName: product?.name ?? "Nome do produto",
    productDescription: product?.description ?? "Descrição do produto",
    price: "R$ 129,90",
    originalPrice: "R$ 179,90",
    discountPercent: "28%",
    marketplace: "MERCADO_LIVRE",
    link: "https://exemplo.com/r/abc123",
  };

  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key: string) =>
    key in facts ? facts[key] : match
  );
}

interface TemplateFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  previewProduct: ProductOption | undefined;
  template?: ContentTemplate | null;
  initialPresetId?: string | null;
  onCreated: (template: ContentTemplate) => void;
}

export function TemplateFormDialog({
  open,
  onOpenChange,
  previewProduct,
  template,
  initialPresetId,
  onCreated,
}: TemplateFormDialogProps) {
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [presets, setPresets] = useState<ContentTemplatePreset[]>([]);

  const {
    register,
    handleSubmit,
    watch,
    reset,
    setValue,
    formState: { errors },
  } = useForm<TemplateFormData>({
    resolver: zodResolver(templateSchema),
    defaultValues: { name: "", body: "" },
  });

  useEffect(() => {
    if (open) {
      setError("");
      reset({ name: template?.name ?? "", body: template?.body ?? "" });
    }
  }, [open, template, reset]);

  useEffect(() => {
    if (open && presets.length === 0) {
      api
        .get<ContentTemplatePreset[]>("/content-templates/presets")
        .then((res) => setPresets(res.data))
        .catch(() => setPresets([]));
    }
  }, [open, presets.length]);

  const body = watch("body");

  // Chegando de outra tela com um preset (ex.: cupom), preenche o formulário novo com ele.
  useEffect(() => {
    const preset = presets.find((p) => p.id === initialPresetId);
    if (open && !template && preset) {
      setValue("body", preset.body, { shouldDirty: true, shouldValidate: true });
      setValue("name", preset.name, { shouldDirty: true });
    }
  }, [open, template, initialPresetId, presets, setValue]);

  const applyPreset = (preset: ContentTemplatePreset) => {
    setValue("body", preset.body, { shouldDirty: true, shouldValidate: true });
    if (!template) {
      setValue("name", preset.name, { shouldDirty: true });
    }
  };

  const onSubmit = async (data: TemplateFormData) => {
    setIsSaving(true);
    setError("");
    try {
      const response = template
        ? await api.put<ContentTemplate>(`/content-templates/${template.id}`, data)
        : await api.post<ContentTemplate>("/content-templates", data);
      onCreated(response.data);
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao salvar o template"));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{template ? "Editar template" : "Novo template de conteúdo"}</DialogTitle>
          <DialogDescription className="sr-only">
            Defina o texto do template usado nas postagens das automações.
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
          {presets.length > 0 && (
            <div>
              <Label className="mb-2 block text-sm font-medium">Templates prontos</Label>
              <div className="flex flex-wrap gap-2">
                {presets.map((preset) => (
                  <Button
                    key={preset.id}
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => applyPreset(preset)}
                    disabled={isSaving}
                  >
                    {preset.name}
                  </Button>
                ))}
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Escolha um pra preencher o texto abaixo — dá pra editar tudo antes de salvar.
              </p>
            </div>
          )}

          <div>
            <Label htmlFor="templateName" className="mb-2 block text-sm font-medium">
              Nome
            </Label>
            <Input id="templateName" {...register("name")} disabled={isSaving} />
            {errors.name && <p className="mt-1 text-sm text-destructive">{errors.name.message}</p>}
          </div>

          <div>
            <Label htmlFor="templateBody" className="mb-2 block text-sm font-medium">
              Texto
            </Label>
            <textarea
              id="templateBody"
              rows={4}
              placeholder={
                "🔥 {{productName}} com condição especial!\n\n{{productDescription}}\n\nConfira: {{link}}"
              }
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              {...register("body")}
              disabled={isSaving}
            />
            {errors.body && <p className="mt-1 text-sm text-destructive">{errors.body.message}</p>}
            <p className="mt-1 text-xs text-muted-foreground">
              Placeholders disponíveis: {KNOWN_PLACEHOLDERS.map((p) => `{{${p}}}`).join(", ")}
            </p>
          </div>

          {body && (
            <div>
              <Label className="mb-2 block text-sm font-medium">Pré-visualização</Label>
              <div className="whitespace-pre-wrap rounded-lg border border-border bg-muted p-3 text-sm">
                {renderPreview(body, previewProduct)}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button type="submit" disabled={isSaving}>
              {getSubmitLabel(isSaving, !!template)}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
