"use client";

import { useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useForm } from "react-hook-form";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { ConnectionFormDialog } from "./connection-form-dialog";
import { TemplateFormDialog } from "./template-form-dialog";
import { toCampaignPayload } from "./to-campaign-payload";
import type { Campaign } from "./types";
import { useWizardOptions } from "./use-wizard-options";
import { STEP_FIELDS, STEP_TITLES, wizardSchema, type WizardFormData } from "./wizard-schema";
import { StepChannel } from "./wizard-steps/step-channel";
import { StepContent } from "./wizard-steps/step-content";
import { StepProducts } from "./wizard-steps/step-products";
import { StepReview } from "./wizard-steps/step-review";
import { StepSchedule } from "./wizard-steps/step-schedule";

interface AutomationWizardProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}

export function AutomationWizard({
  open,
  onOpenChange,
  onCreated,
}: Readonly<AutomationWizardProps>) {
  const [step, setStep] = useState(0);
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
  }, [open, reset]);

  const { connections, setConnections, templates, setTemplates, products, reloadConnections } =
    useWizardOptions(open);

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
    const response = await api.post<Campaign>("/campaigns", toCampaignPayload(data));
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
            <DialogDescription className="sr-only">
              Siga os passos para criar uma automação de postagens.
            </DialogDescription>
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

          {step === 0 && (
            <StepChannel
              connections={connections}
              control={control}
              errors={errors}
              onConnectNew={() => setIsConnectionDialogOpen(true)}
            />
          )}
          {step === 1 && <StepProducts products={products} control={control} errors={errors} />}
          {step === 2 && (
            <StepContent
              templates={templates}
              control={control}
              errors={errors}
              onCreateTemplate={() => setIsTemplateDialogOpen(true)}
            />
          )}
          {step === 3 && (
            <StepSchedule
              register={register}
              control={control}
              errors={errors}
              isSaving={isSaving}
            />
          )}
          {step === 4 && (
            <StepReview
              selectedConnection={selectedConnection}
              selectedProductCount={selectedProducts.length}
              selectedTemplate={selectedTemplate}
              values={values}
            />
          )}

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={goBack}
              disabled={step === 0 || isSaving}
            >
              <ChevronLeft className="me-2 h-4 w-4 rtl:rotate-180" aria-hidden="true" />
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
                <ChevronRight className="ms-2 h-4 w-4 rtl:rotate-180" aria-hidden="true" />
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
        onStepClosed={reloadConnections}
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
