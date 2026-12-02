"use client";

import { useEffect, useState } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { zapiApi } from "@/components/zapi/zapi-api";
import { ZapiConsentCard } from "@/components/zapi/zapi-consent-card";
import { ZapiGroupsCard } from "@/components/zapi/zapi-groups-card";
import { ZapiPairingCard } from "@/components/zapi/zapi-pairing-card";
import type { ZapiConnection, ZapiConsent } from "@/components/zapi/zapi-types";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";

import { botTemplatesApi, type ActivatedCampaign, type BotTemplate } from "./bot-templates-api";

interface BotActivationWizardProps {
  bot: BotTemplate;
  onCancel: () => void;
  /** Depois de criar a campanha, a galeria recarrega o uso do plano. */
  onActivated: () => void;
}

/**
 * Assistente do cliente: bot escolhido, grupo (QR Code e escolha na lista, pelos cartões do WhatsApp) e criação da campanha.
 * Não decide regra de plano nem de limite: o backend recusa e a tela só mostra a mensagem.
 */
export function BotActivationWizard({
  bot,
  onCancel,
  onActivated,
}: Readonly<BotActivationWizardProps>): React.JSX.Element {
  const t = useTranslations("BotTemplates.wizard");
  const activateErrors: Record<number, string> = { 404: t("notFound") };
  const [consent, setConsent] = useState<ZapiConsent | null>(null);
  const [connections, setConnections] = useState<ZapiConnection[]>([]);
  const [paired, setPaired] = useState(false);
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<ActivatedCampaign | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([zapiApi.getConsent(), zapiApi.listConnections()])
      .then(([loadedConsent, loadedConnections]) => {
        if (cancelled) {
          return;
        }
        setConsent(loadedConsent);
        setConnections(loadedConnections);
        setShowNew(loadedConnections.length === 0);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(getApiErrorMessage(err, t("loadError")));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  const activate = async () => {
    if (!chosenId || isSaving) {
      return;
    } // evita criar duas campanhas com clique duplo
    setIsSaving(true);
    setError("");
    try {
      setCreated(await botTemplatesApi.activate(bot.id, chosenId));
      onActivated();
    } catch (err) {
      const status = getApiErrorStatus(err);
      setError(
        (status === undefined ? undefined : activateErrors[status]) ??
          getApiErrorMessage(err, t("createError"))
      );
    } finally {
      setIsSaving(false);
    }
  };

  if (created) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("createdTitle")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>
            {t.rich("createdBody", {
              name: created.name,
              strong: (chunks) => <strong>{chunks}</strong>,
              link: (chunks) => (
                <Link href="/automations" className="underline underline-offset-4">
                  {chunks}
                </Link>
              ),
            })}
          </p>
          <Button variant="outline" onClick={onCancel}>
            {t("back")}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const activeConnections = connections.filter((c) => c.isActive);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("title", { name: bot.name })}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p>{bot.description}</p>
          <p>{t("interval", { minutes: bot.intervalMinutes })}</p>
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t("step1")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {activeConnections.length > 0 && (
            <ul className="space-y-2">
              {activeConnections.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-2">
                  <span className="text-sm">{c.label}</span>
                  <Button
                    size="sm"
                    variant={chosenId === c.id ? "default" : "outline"}
                    aria-pressed={chosenId === c.id}
                    onClick={() => setChosenId(c.id)}
                  >
                    {chosenId === c.id ? t("chosen") : t("useGroup")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {!showNew && (
            <Button variant="outline" size="sm" onClick={() => setShowNew(true)}>
              {t("newGroup")}
            </Button>
          )}
        </CardContent>
      </Card>

      {showNew && (
        <div className="space-y-4">
          {consent && <ZapiConsentCard consent={consent} onAccepted={setConsent} />}
          <ZapiPairingCard
            enabled={consent?.accepted === true}
            onConnected={() => setPaired(true)}
          />
          {consent?.accepted && (
            <ZapiGroupsCard
              paired={paired}
              onConnected={(connection) => {
                setConnections((current) => [connection, ...current]);
                setChosenId(connection.id);
                setShowNew(false);
              }}
            />
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button disabled={!chosenId || isSaving} onClick={() => void activate()}>
          {isSaving ? t("creating") : t("create")}
        </Button>
        <Button variant="outline" onClick={onCancel} disabled={isSaving}>
          {t("cancel")}
        </Button>
      </div>
    </div>
  );
}
