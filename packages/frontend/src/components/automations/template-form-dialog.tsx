"use client";

import { useEffect, useRef, useState } from "react";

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

// Mesmo conjunto fechado do backend (`TEMPLATE_VARIABLES`, content/utils/render-template.ts), em chave simples.
const KNOWN_PLACEHOLDERS = [
  "nome",
  "preco",
  "preco_original",
  "desconto",
  "link",
  "cupom",
  "validade",
  "marketplace",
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
    nome: product?.name ?? "Nome do produto",
    preco: "R$ 129,90",
    preco_original: "R$ 179,90",
    desconto: "28%",
    link: "https://exemplo.com/r/abc123",
    cupom: "CUPOM10",
    validade: "31/12",
    marketplace: "MERCADO_LIVRE",
  };

  return body.replace(/\{(\w+)\}/g, (match, key: string) => (key in facts ? facts[key] : match));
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
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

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

  const bodyField = register("body");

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

  // Insere `{variavel}` na posição do cursor (ou substitui a seleção): ninguém precisa digitar as chaves à mão.
  const insertVariable = (name: string) => {
    const field = bodyRef.current;
    const current = field?.value ?? body ?? "";
    const start = field?.selectionStart ?? current.length;
    const end = field?.selectionEnd ?? current.length;
    const token = `{${name}}`;
    setValue("body", current.slice(0, start) + token + current.slice(end), {
      shouldDirty: true,
      shouldValidate: true,
    });
    const caret = start + token.length;
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(caret, caret);
    });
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
              placeholder={"🔥 {nome} com condição especial!\n\nConfira: {link}"}
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
              aria-describedby="templateBodyCount"
              {...bodyField}
              ref={(element) => {
                bodyField.ref(element);
                bodyRef.current = element;
              }}
              disabled={isSaving}
            />
            {errors.body && <p className="mt-1 text-sm text-destructive">{errors.body.message}</p>}
            <div className="mt-2">
              <p className="mb-1 text-xs text-muted-foreground">Inserir variável no texto:</p>
              <div className="flex flex-wrap gap-1">
                {KNOWN_PLACEHOLDERS.map((placeholder) => (
                  <Button
                    key={placeholder}
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 px-2 font-mono text-xs"
                    onClick={() => insertVariable(placeholder)}
                    disabled={isSaving}
                  >
                    {`{${placeholder}}`}
                  </Button>
                ))}
              </div>
            </div>
            <p
              id="templateBodyCount"
              className="mt-1 text-xs text-muted-foreground"
              aria-live="polite"
            >
              {body.length} caracteres (sem contar o aviso de afiliado e a assinatura do canal, que
              entram no envio)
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
