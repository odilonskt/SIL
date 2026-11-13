"use client";

import { useId, useState } from "react";

import { ExternalLink } from "lucide-react";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  saveMarketplaceTag,
  testMarketplaceTag,
  type MarketplaceProvider,
  type MarketplaceTagTestResult,
} from "@/lib/api";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";

import { safeHelpUrl, validateFieldValue } from "./affiliation-status";

interface AffiliationConfigDialogProps {
  readonly provider: MarketplaceProvider;
  readonly marketplaceName: string;
  /** Já existe uma afiliação salva (o valor nunca é mostrado, só que está configurado). */
  readonly isConfigured: boolean;
  readonly onClose: () => void;
  /** Chamado depois de gravar (e de testar, quando o teste respondeu). */
  readonly onSaved: (result: MarketplaceTagTestResult | null) => void;
}

type FieldErrors = Record<string, "required" | "tooLong" | "format">;

const INVALID_FIELD_MESSAGE = /^Campo inválido:\s*(\S+)/;

export function AffiliationConfigDialog({
  provider,
  marketplaceName,
  isConfigured,
  onClose,
  onSaved,
}: AffiliationConfigDialogProps) {
  const t = useTranslations("Affiliations");
  const baseId = useId();
  const [values, setValues] = useState<Record<string, string>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [serverErrors, setServerErrors] = useState<Record<string, boolean>>({});
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  const fieldErrors: FieldErrors = {};
  for (const field of provider.fields) {
    const reason = validateFieldValue(field, values[field.key] ?? "");
    if (reason) {
      fieldErrors[field.key] = reason;
    }
  }

  const setValue = (key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
    setServerErrors((prev) => ({ ...prev, [key]: false }));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setTouched(Object.fromEntries(provider.fields.map((f) => [f.key, true])));
    setFormError("");
    if (Object.keys(fieldErrors).length > 0) {
      return;
    }

    // Lojas de ID simples recebem o texto puro; as de vários campos (Awin) recebem um JSON.
    const trimmed = Object.fromEntries(
      provider.fields.map((f) => [f.key, (values[f.key] ?? "").trim()])
    );
    const credential =
      provider.fields.length === 1 && provider.fields[0].key === "tag"
        ? trimmed.tag
        : JSON.stringify(trimmed);

    setIsSaving(true);
    try {
      await saveMarketplaceTag(provider.marketplace, credential);
    } catch (err) {
      const serverMessage = getApiErrorMessage(err, "");
      const key = INVALID_FIELD_MESSAGE.exec(serverMessage)?.[1];
      const field = provider.fields.find((f) => f.key === key);
      if (field) {
        setServerErrors({ [field.key]: true });
        setFormError(t("config.invalidField", { field: field.label }));
      } else if (getApiErrorStatus(err) === 400) {
        setFormError(t("config.invalidGeneric"));
      } else {
        setFormError(t("config.saveFailed"));
      }
      setIsSaving(false);
      return;
    }

    // Salvou: dispara o teste. Se o teste falhar, a afiliação continua salva.
    let result: MarketplaceTagTestResult | null = null;
    try {
      result = await testMarketplaceTag(provider.marketplace);
    } catch (err) {
      setNotice(
        getApiErrorStatus(err) === 429 ? t("config.savedTestLimited") : t("config.savedTestFailed")
      );
    }
    setIsSaving(false);
    onSaved(result);
  };

  const steps = ["step1", "step2", "step3"] as const;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent closeLabel={t("config.close")}>
        <DialogHeader>
          <DialogTitle>{t("config.title", { name: marketplaceName })}</DialogTitle>
          <DialogDescription>{t("config.description")}</DialogDescription>
        </DialogHeader>

        <ol className="list-decimal space-y-1 ps-5 text-sm text-muted-foreground">
          {steps.map((step) => (
            <li key={step}>{t(`config.${step}`)}</li>
          ))}
        </ol>

        <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
          {formError && (
            <Alert variant="destructive">
              <AlertDescription>{formError}</AlertDescription>
            </Alert>
          )}
          {notice && (
            <Alert>
              <AlertDescription role="status">{notice}</AlertDescription>
            </Alert>
          )}
          {isConfigured && (
            <p className="text-sm text-muted-foreground">{t("config.alreadyConfigured")}</p>
          )}

          {provider.fields.map((field) => {
            const inputId = `${baseId}-${field.key}`;
            const errorId = `${inputId}-error`;
            const reason = touched[field.key] ? fieldErrors[field.key] : undefined;
            const hasError = Boolean(reason) || serverErrors[field.key] === true;
            const helpUrl = safeHelpUrl(field.helpUrl);
            return (
              <div key={field.key} className="space-y-1.5">
                <Label htmlFor={inputId}>
                  {field.label}
                  {!field.required && (
                    <span className="ms-1 text-muted-foreground">({t("config.optional")})</span>
                  )}
                </Label>
                <Input
                  id={inputId}
                  name={field.key}
                  type={field.secret ? "password" : "text"}
                  autoComplete="off"
                  spellCheck={false}
                  dir="ltr"
                  maxLength={field.maxLength + 20}
                  value={values[field.key] ?? ""}
                  placeholder={isConfigured && field.secret ? t("config.secretConfigured") : ""}
                  aria-invalid={hasError}
                  aria-describedby={hasError ? errorId : undefined}
                  onChange={(e) => setValue(field.key, e.target.value)}
                  onBlur={() => setTouched((prev) => ({ ...prev, [field.key]: true }))}
                />
                {reason && (
                  <p id={errorId} role="alert" className="text-sm text-destructive">
                    {t(`config.errors.${reason}`, { max: field.maxLength })}
                  </p>
                )}
                {!reason && serverErrors[field.key] && (
                  <p id={errorId} role="alert" className="text-sm text-destructive">
                    {t("config.errors.server")}
                  </p>
                )}
                {helpUrl && (
                  <a
                    href={helpUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-sm text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {t("config.helpLink")}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="sr-only">{t("config.opensNewTab")}</span>
                  </a>
                )}
              </div>
            );
          })}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={onClose}>
              {t("config.later")}
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? t("config.saving") : t("config.save")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
