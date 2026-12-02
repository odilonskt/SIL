"use client";

import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ExternalLink } from "@/components/ui/external-link";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SecretInput } from "@/components/ui/secret-input";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { useFocusOnError } from "@/lib/use-focus-on-error";

import {
  AWIN_MARKETPLACES,
  MARKETPLACE_HELP_URL,
  MARKETPLACE_LABEL,
  OWN_API_CREDENTIAL_FIELDS,
  type SupportedMarketplace,
} from "./types";

interface MarketplaceKeysDialogProps {
  marketplace: SupportedMarketplace;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Chamado depois de salvar com sucesso; o pai mostra o resultado e fecha o modal. */
  onSaved: (marketplace: SupportedMarketplace) => void;
}

/**
 * Modal com as chaves de UM serviço (marketplace ou API de afiliado). Os valores digitados nunca ficam guardados
 * depois do envio, e fechar com algo digitado pede confirmação para não perder o que foi escrito.
 */
export function MarketplaceKeysDialog({
  marketplace,
  open,
  onOpenChange,
  onSaved,
}: Readonly<MarketplaceKeysDialogProps>) {
  const [affiliateTag, setAffiliateTag] = useState("");
  const [awinApiToken, setAwinApiToken] = useState("");
  const [awinPublisherId, setAwinPublisherId] = useState("");
  const [awinAdvertiserId, setAwinAdvertiserId] = useState("");
  const [ownValues, setOwnValues] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const errorRef = useFocusOnError<HTMLDivElement>(error);

  const label = MARKETPLACE_LABEL[marketplace];
  const isAwin = AWIN_MARKETPLACES.includes(marketplace);
  const ownFields = OWN_API_CREDENTIAL_FIELDS[marketplace];
  const helpUrl = MARKETPLACE_HELP_URL[marketplace as keyof typeof MARKETPLACE_HELP_URL];

  const awinFilled = [awinApiToken, awinPublisherId, awinAdvertiserId].every((v) => v.trim());
  let canSave = affiliateTag.trim() !== "";
  if (ownFields) {
    canSave = ownFields.every((f) => !f.required || Boolean(ownValues[f.key]?.trim()));
  } else if (isAwin) {
    canSave = awinFilled;
  }

  const isDirty =
    affiliateTag !== "" ||
    awinApiToken !== "" ||
    awinPublisherId !== "" ||
    awinAdvertiserId !== "" ||
    Object.values(ownValues).some((v) => v !== "");

  const handleSave = async () => {
    let credential: string;
    if (ownFields) {
      if (ownFields.some((f) => f.required && !ownValues[f.key]?.trim())) {
        setError(`Preencha todas as chaves de ${label}`);
        return;
      }
      credential = JSON.stringify(
        Object.fromEntries(ownFields.map((f) => [f.key, (ownValues[f.key] ?? "").trim()]))
      );
    } else if (isAwin) {
      if (!awinFilled) {
        setError("Informe o token da API, o Publisher ID e o Advertiser ID da Awin");
        return;
      }
      credential = JSON.stringify({
        apiToken: awinApiToken.trim(),
        publisherId: awinPublisherId.trim(),
        advertiserId: awinAdvertiserId.trim(),
      });
    } else {
      if (!affiliateTag.trim()) {
        setError("Informe seu ID de afiliado");
        return;
      }
      credential = affiliateTag.trim();
    }

    setIsSaving(true);
    setError("");
    try {
      await api.put("/marketplace-tags", { marketplace, affiliateTag: credential });
      onSaved(marketplace);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao salvar o ID de afiliado"));
    } finally {
      setIsSaving(false);
    }
  };

  const requestClose = (next: boolean) => {
    if (next || isSaving) {
      return;
    }
    if (isDirty) {
      setConfirmDiscard(true);
    } else {
      onOpenChange(false);
    }
  };

  const fieldClass = "mb-2 block text-sm font-medium";

  return (
    <>
      <Dialog open={open} onOpenChange={requestClose}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Chaves de {label}</DialogTitle>
            <DialogDescription>
              {ownFields
                ? `Chaves da sua conta de afiliado em ${label}. Ficam cifradas e não são exibidas de novo; para trocar, salve novamente.`
                : isAwin
                  ? `${label} é atendido pela Awin. Gere o token em ui.awin.com/awin-api e informe o Advertiser ID da loja.`
                  : `Informe seu ID de afiliado em ${label} para gerar links.`}
            </DialogDescription>
          </DialogHeader>

          {helpUrl && (
            <p className="text-xs text-muted-foreground">
              Onde encontrar: <ExternalLink href={helpUrl}>documentação de {label}</ExternalLink>
            </p>
          )}

          {error && (
            <Alert ref={errorRef} tabIndex={-1} variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form
            className="space-y-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              if (canSave && !isSaving) {
                void handleSave();
              }
            }}
          >
            {ownFields?.map((f) => (
              <div key={f.key}>
                <Label htmlFor={`own-${f.key}`} className={fieldClass}>
                  {f.label}
                </Label>
                {f.secret ? (
                  <SecretInput
                    id={`own-${f.key}`}
                    fieldLabel={f.label}
                    value={ownValues[f.key] ?? ""}
                    onChange={(e) => setOwnValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    disabled={isSaving}
                  />
                ) : (
                  <Input
                    id={`own-${f.key}`}
                    autoComplete="off"
                    maxLength={256}
                    value={ownValues[f.key] ?? ""}
                    onChange={(e) => setOwnValues((prev) => ({ ...prev, [f.key]: e.target.value }))}
                    disabled={isSaving}
                  />
                )}
              </div>
            ))}

            {!ownFields && isAwin && (
              <>
                <div>
                  <Label htmlFor="awinApiToken" className={fieldClass}>
                    Token da API (OAuth2)
                  </Label>
                  <SecretInput
                    id="awinApiToken"
                    fieldLabel="Token da API (OAuth2)"
                    value={awinApiToken}
                    onChange={(e) => setAwinApiToken(e.target.value)}
                    disabled={isSaving}
                  />
                </div>
                <div>
                  <Label htmlFor="awinPublisherId" className={fieldClass}>
                    Publisher ID
                  </Label>
                  <Input
                    id="awinPublisherId"
                    maxLength={32}
                    inputMode="numeric"
                    value={awinPublisherId}
                    onChange={(e) => setAwinPublisherId(e.target.value)}
                    disabled={isSaving}
                  />
                </div>
                <div>
                  <Label htmlFor="awinAdvertiserId" className={fieldClass}>
                    Advertiser ID ({label})
                  </Label>
                  <Input
                    id="awinAdvertiserId"
                    maxLength={32}
                    inputMode="numeric"
                    value={awinAdvertiserId}
                    onChange={(e) => setAwinAdvertiserId(e.target.value)}
                    disabled={isSaving}
                  />
                </div>
              </>
            )}

            {!ownFields && !isAwin && (
              <div>
                <Label htmlFor="affiliateTag" className={fieldClass}>
                  Seu ID de afiliado
                </Label>
                <Input
                  id="affiliateTag"
                  maxLength={100}
                  value={affiliateTag}
                  onChange={(e) => setAffiliateTag(e.target.value)}
                  disabled={isSaving}
                />
              </div>
            )}

            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" onClick={() => requestClose(false)} disabled={isSaving}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isSaving || !canSave} aria-describedby={canSave ? undefined : "keys-blocked-reason"}>
                {isSaving ? "Salvando..." : "Salvar"}
              </Button>
            </DialogFooter>
            {!canSave && (
              <p id="keys-blocked-reason" className="text-xs text-muted-foreground">
                Preencha todos os campos obrigatórios para salvar.
              </p>
            )}
          </form>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDiscard}
        title="Descartar o que foi digitado?"
        description="As chaves digitadas ainda não foram salvas. Se você fechar agora, elas serão perdidas."
        confirmLabel="Descartar"
        destructive
        onConfirm={() => {
          setConfirmDiscard(false);
          onOpenChange(false);
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </>
  );
}
