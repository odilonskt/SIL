"use client";

import { useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronLeft, ChevronRight, Plus } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import * as z from "zod";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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

import { ConnectionFormDialog } from "./connection-form-dialog";
import { TemplateFormDialog } from "./template-form-dialog";
import {
  APPROVAL_MODE_LABEL,
  PLATFORM_LABEL,
  type Campaign,
  type CampaignApprovalMode,
  type ContentTemplate,
  type ProductOption,
  type SocialConnection,
} from "./types";

const optionalPositiveNumber = z
  .string()
  .optional()
  .refine((v) => !v || (!Number.isNaN(Number(v)) && Number(v) >= 0), "Deve ser um número válido");

const wizardSchema = z.object({
  connectionId: z.string().min(1, "Selecione um canal"),
  productIds: z.array(z.string()).min(1, "Selecione pelo menos um produto"),
  templateId: z.string().min(1, "Selecione um template"),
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

type WizardFormData = z.infer<typeof wizardSchema>;

const STEP_FIELDS: (keyof WizardFormData)[][] = [
  ["connectionId"],
  ["productIds"],
  ["templateId"],
  ["name", "intervalMinutes", "approvalMode"],
  [],
];

const STEP_TITLES = ["Canal", "Produtos", "Conteúdo", "Programação", "Revisão"];

interface AutomationWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}

export function AutomationWizard({ open, onOpenChange, onCreated }: AutomationWizardProps) {
  const [step, setStep] = useState(0);
  const [connections, setConnections] = useState<SocialConnection[]>([]);
  const [templates, setTemplates] = useState<ContentTemplate[]>([]);
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [isConnectionDialogOpen, setIsConnectionDialogOpen] = useState(false);
  const [isTemplateDialogOpen, setIsTemplateDialogOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [activationWarning, setActivationWarning] = useState("");

  const {
    register,
    control,
    handleSubmit,
    trigger,
    watch,
    reset,
    setValue,
    formState: { errors },
  } = useForm<WizardFormData>({
    resolver: zodResolver(wizardSchema),
    defaultValues: {
      connectionId: "",
      productIds: [],
      templateId: "",
      name: "",
      intervalMinutes: "60",
      approvalMode: "SEMI_AUTOMATIC",
      minPrice: "",
      maxPrice: "",
      minDiscountPercent: "",
      minRating: "",
    },
  });

  useEffect(() => {
    if (!open) {
      return;
    }
    setStep(0);
    setError("");
    setActivationWarning("");
    reset();
    // TikTok Shop não posta mensagem em canal (só gera link de produto via
    // OAuth de criador — ver TikTokShopPanel), então nunca deveria ser
    // selecionável aqui: uma campanha usando essa conexão sempre falharia.
    api
      .get<SocialConnection[]>("/automation/connections")
      .then((r) => setConnections(r.data.filter((c) => c.platform !== "TIKTOK_SHOP")))
      .catch(() => {});
    api
      .get<ContentTemplate[]>("/content-templates")
      .then((r) => setTemplates(r.data))
      .catch(() => {});
    api
      .get<{ products: ProductOption[] }>("/products", { params: { limit: 100 } })
      .then((r) => setProducts(r.data.products))
      .catch(() => {});
  }, [open, reset]);

  const values = watch();
  const selectedProducts = products.filter((p) => values.productIds?.includes(p.id));
  const selectedConnection = connections.find((c) => c.id === values.connectionId);
  const selectedTemplate = templates.find((t) => t.id === values.templateId);

  const goNext = async () => {
    const valid = await trigger(STEP_FIELDS[step]);
    if (valid) {
      setStep((s) => Math.min(s + 1, STEP_TITLES.length - 1));
    }
  };
  const goBack = () => setStep((s) => Math.max(s - 1, 0));

  const createDraft = async (data: WizardFormData) => {
    const response = await api.post<Campaign>("/campaigns", {
      name: data.name,
      connectionId: data.connectionId,
      templateId: data.templateId,
      productIds: data.productIds,
      intervalMinutes: Number(data.intervalMinutes),
      approvalMode: data.approvalMode,
      minPrice: data.minPrice ? Number(data.minPrice) : undefined,
      maxPrice: data.maxPrice ? Number(data.maxPrice) : undefined,
      minDiscountPercent: data.minDiscountPercent ? Number(data.minDiscountPercent) : undefined,
      minRating: data.minRating ? Number(data.minRating) : undefined,
    });
    return response.data;
  };

  const onSaveDraft = handleSubmit(async (data) => {
    setIsSaving(true);
    setError("");
    try {
      await createDraft(data);
      onCreated();
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao criar a automação"));
    } finally {
      setIsSaving(false);
    }
  });

  const onSaveAndActivate = handleSubmit(async (data) => {
    setIsSaving(true);
    setError("");
    setActivationWarning("");
    try {
      const campaign = await createDraft(data);
      try {
        await api.patch(`/campaigns/${campaign.id}/activate`);
      } catch (activateErr) {
        setActivationWarning(
          `A automação foi salva como rascunho, mas não pôde ser ativada: ${getApiErrorMessage(activateErr, "erro desconhecido")}`
        );
      }
      onCreated();
      onOpenChange(false);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao criar a automação"));
    } finally {
      setIsSaving(false);
    }
  });

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Nova automação — {STEP_TITLES[step]}</DialogTitle>
          </DialogHeader>

          <div className="flex items-center gap-1">
            {STEP_TITLES.map((title, index) => (
              <div
                key={title}
                className={`h-1 flex-1 rounded-full ${index <= step ? "bg-primary" : "bg-muted"}`}
              />
            ))}
          </div>

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {activationWarning && (
            <Alert>
              <AlertDescription>{activationWarning}</AlertDescription>
            </Alert>
          )}

          {/* Passo 1: Canal */}
          {step === 0 && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Escolha o canal onde a automação vai publicar.
              </p>
              {connections.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum canal conectado ainda.</p>
              ) : (
                <Controller
                  name="connectionId"
                  control={control}
                  render={({ field }) => (
                    <ul className="space-y-2">
                      {connections.map((connection) => (
                        <li key={connection.id}>
                          <button
                            type="button"
                            onClick={() => field.onChange(connection.id)}
                            className={`flex w-full items-center justify-between rounded-lg border p-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                              field.value === connection.id
                                ? "border-primary bg-primary/5"
                                : "border-border hover:bg-accent"
                            }`}
                          >
                            <span className="font-medium">{connection.label}</span>
                            <Badge variant="outline">{PLATFORM_LABEL[connection.platform]}</Badge>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                />
              )}
              {errors.connectionId && (
                <p className="text-sm text-destructive">{errors.connectionId.message}</p>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsConnectionDialogOpen(true)}
              >
                <Plus className="mr-2 h-4 w-4" />
                Conectar novo canal
              </Button>
            </div>
          )}

          {/* Passo 2: Produtos */}
          {step === 1 && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Selecione os produtos que essa automação pode divulgar.
              </p>
              {products.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum produto aprovado disponível.</p>
              ) : (
                <Controller
                  name="productIds"
                  control={control}
                  render={({ field }) => (
                    <ul className="max-h-72 space-y-2 overflow-y-auto">
                      {products.map((product) => {
                        const checked = field.value.includes(product.id);
                        return (
                          <li key={product.id}>
                            <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 text-sm hover:bg-accent">
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(value) => {
                                  field.onChange(
                                    value
                                      ? [...field.value, product.id]
                                      : field.value.filter((id) => id !== product.id)
                                  );
                                }}
                              />
                              <span>
                                <span className="block font-medium">{product.name}</span>
                                <span className="line-clamp-1 text-xs text-muted-foreground">
                                  {product.description}
                                </span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                />
              )}
              {errors.productIds && (
                <p className="text-sm text-destructive">{errors.productIds.message}</p>
              )}
            </div>
          )}

          {/* Passo 3: Conteúdo */}
          {step === 2 && (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Escolha o template de texto que vai ser usado nas publicações.
              </p>
              {templates.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nenhum template criado ainda.</p>
              ) : (
                <Controller
                  name="templateId"
                  control={control}
                  render={({ field }) => (
                    <ul className="space-y-2">
                      {templates.map((template) => (
                        <li key={template.id}>
                          <button
                            type="button"
                            onClick={() => field.onChange(template.id)}
                            className={`w-full rounded-lg border p-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
                              field.value === template.id
                                ? "border-primary bg-primary/5"
                                : "border-border hover:bg-accent"
                            }`}
                          >
                            <span className="block font-medium">{template.name}</span>
                            <span className="line-clamp-2 text-xs text-muted-foreground">
                              {template.body}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                />
              )}
              {errors.templateId && (
                <p className="text-sm text-destructive">{errors.templateId.message}</p>
              )}
              <Button type="button" variant="outline" onClick={() => setIsTemplateDialogOpen(true)}>
                <Plus className="mr-2 h-4 w-4" />
                Criar novo template
              </Button>
            </div>
          )}

          {/* Passo 4: Programação */}
          {step === 3 && (
            <div className="space-y-4">
              <div>
                <Label htmlFor="name" className="mb-2 block text-sm font-medium">
                  Nome da automação
                </Label>
                <Input id="name" {...register("name")} disabled={isSaving} />
                {errors.name && (
                  <p className="mt-1 text-sm text-destructive">{errors.name.message}</p>
                )}
              </div>

              <div>
                <Label htmlFor="intervalMinutes" className="mb-2 block text-sm font-medium">
                  Intervalo entre publicações (minutos)
                </Label>
                <Input
                  id="intervalMinutes"
                  type="number"
                  min={5}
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
                        {(Object.keys(APPROVAL_MODE_LABEL) as CampaignApprovalMode[]).map(
                          (mode) => (
                            <SelectItem key={mode} value={mode}>
                              {APPROVAL_MODE_LABEL[mode]}
                            </SelectItem>
                          )
                        )}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>

              <details className="rounded-lg border border-border p-3">
                <summary className="cursor-pointer text-sm font-medium">
                  Filtros de oferta (opcional)
                </summary>
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="minPrice" className="mb-2 block text-xs font-medium">
                      Preço mínimo
                    </Label>
                    <Input
                      id="minPrice"
                      type="number"
                      step="0.01"
                      {...register("minPrice")}
                      disabled={isSaving}
                    />
                  </div>
                  <div>
                    <Label htmlFor="maxPrice" className="mb-2 block text-xs font-medium">
                      Preço máximo
                    </Label>
                    <Input
                      id="maxPrice"
                      type="number"
                      step="0.01"
                      {...register("maxPrice")}
                      disabled={isSaving}
                    />
                  </div>
                  <div>
                    <Label htmlFor="minDiscountPercent" className="mb-2 block text-xs font-medium">
                      Desconto mínimo (%)
                    </Label>
                    <Input
                      id="minDiscountPercent"
                      type="number"
                      {...register("minDiscountPercent")}
                      disabled={isSaving}
                    />
                  </div>
                  <div>
                    <Label htmlFor="minRating" className="mb-2 block text-xs font-medium">
                      Nota mínima
                    </Label>
                    <Input
                      id="minRating"
                      type="number"
                      step="0.1"
                      {...register("minRating")}
                      disabled={isSaving}
                    />
                  </div>
                </div>
              </details>
            </div>
          )}

          {/* Passo 5: Revisão */}
          {step === 4 && (
            <div className="space-y-3">
              <Card>
                <CardContent className="space-y-2 pt-6 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Canal</span>
                    <span className="font-medium">
                      {selectedConnection
                        ? `${selectedConnection.label} (${PLATFORM_LABEL[selectedConnection.platform]})`
                        : "—"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Produtos</span>
                    <span className="font-medium">{selectedProducts.length} selecionado(s)</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Template</span>
                    <span className="font-medium">{selectedTemplate?.name ?? "—"}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Intervalo</span>
                    <span className="font-medium">{values.intervalMinutes} min</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Aprovação</span>
                    <span className="font-medium">{APPROVAL_MODE_LABEL[values.approvalMode]}</span>
                  </div>
                </CardContent>
              </Card>
              <p className="text-xs text-muted-foreground">
                Você pode salvar como rascunho e ativar depois, ou já ativar agora.
              </p>
            </div>
          )}

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={goBack}
              disabled={step === 0 || isSaving}
            >
              <ChevronLeft className="mr-1 h-4 w-4" />
              Voltar
            </Button>

            {step < STEP_TITLES.length - 1 ? (
              <Button
                type="button"
                onClick={() => {
                  void goNext();
                }}
              >
                Próximo
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            ) : (
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    void onSaveDraft();
                  }}
                  disabled={isSaving}
                >
                  {isSaving ? "Salvando..." : "Salvar como rascunho"}
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    void onSaveAndActivate();
                  }}
                  disabled={isSaving}
                >
                  {isSaving ? "Salvando..." : "Salvar e ativar"}
                </Button>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <ConnectionFormDialog
        open={isConnectionDialogOpen}
        onOpenChange={setIsConnectionDialogOpen}
        onCreated={(connection) => {
          setConnections((prev) => [connection, ...prev]);
          setValue("connectionId", connection.id, { shouldValidate: true });
        }}
      />
      <TemplateFormDialog
        open={isTemplateDialogOpen}
        onOpenChange={setIsTemplateDialogOpen}
        previewProduct={selectedProducts[0]}
        onCreated={(template) => {
          setTemplates((prev) => [template, ...prev]);
          setValue("templateId", template.id, { shouldValidate: true });
        }}
      />
    </>
  );
}
