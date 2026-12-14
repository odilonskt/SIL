"use client";

import { useEffect, useState } from "react";

import Link from "next/link";
import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { getApiErrorMessage, getApiErrorStatus } from "@/lib/errors";
import { useFocusOnError } from "@/lib/use-focus-on-error";

import { zapiApi } from "./zapi-api";
import { ZapiConnectionsCard } from "./zapi-connections-card";
import { ZapiConsentCard } from "./zapi-consent-card";
import { ZapiGroupsCard } from "./zapi-groups-card";
import { ZapiLimitsCard } from "./zapi-limits-card";
import { ZapiPairingCard } from "./zapi-pairing-card";
import { ZAPI_STEP_IDS, ZapiStepNav } from "./zapi-step-nav";
import type { ZapiConnection, ZapiConsent, ZapiLimits } from "./zapi-types";

/**
 * Tela "WhatsApp em grupos (QR Code)": termo de risco, QR Code, grupo e conexões. Só orquestra os cartões; as regras
 * (bot admin, só-admin-fala, limites) ficam no backend. As credenciais da instância vivem só em memória.
 */
export function ZapiWhatsappPage(): React.JSX.Element {
  const t = useTranslations("Zapi");
  const tStates = useTranslations("States");
  const [consent, setConsent] = useState<ZapiConsent | null>(null);
  const [limits, setLimits] = useState<ZapiLimits | null>(null);
  const [connections, setConnections] = useState<ZapiConnection[]>([]);
  const [paired, setPaired] = useState(false);
  const [error, setError] = useState("");
  // 403 ao carregar = o plano não inclui o recurso: aviso calmo com caminho para assinar, não um erro.
  const [planBlocked, setPlanBlocked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const errorRef = useFocusOnError<HTMLDivElement>(error);

  useEffect(() => {
    let cancelled = false;
    Promise.all([zapiApi.getConsent(), zapiApi.listConnections(), zapiApi.getLimits()])
      .then(([loadedConsent, loadedConnections, loadedLimits]) => {
        if (!cancelled) {
          setConsent(loadedConsent);
          setConnections(loadedConnections);
          setLimits(loadedLimits);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        if (getApiErrorStatus(err) === 403) {
          setPlanBlocked(true);
        } else {
          setError(getApiErrorMessage(err, t("loadError")));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [attempt, t]);

  const retry = () => {
    setError("");
    setAttempt((current) => current + 1);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {planBlocked && (
        <Alert variant="warning" role="status">
          <AlertDescription className="space-y-3">
            <p className="font-medium">{t("planTitle")}</p>
            <p>{t("planBody")}</p>
            <Link href="/settings/billing" className={buttonVariants({ size: "sm" })}>
              {t("seePlans")}
            </Link>
          </AlertDescription>
        </Alert>
      )}
      {error && (
        <Alert ref={errorRef} tabIndex={-1} variant="destructive">
          <AlertDescription className="space-y-3">
            <p>{error}</p>
            <Button type="button" variant="outline" size="sm" onClick={retry}>
              {t("retry")}
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <p className="text-sm text-muted-foreground">
        <Link href="/bots/whatsapp/mensagens" className="font-medium underline underline-offset-4">
          Enviar mensagem para os grupos
        </Link>
        {" · "}
        Prefere um bot pronto?{" "}
        <Link href="/bots/prontos" className="underline underline-offset-4">
          Veja os bots do seu plano
        </Link>
        .
      </p>
      {!consent && !error && !planBlocked && (
        <SkeletonRegion label={tStates("loading")}>
          <Skeleton className="h-52 w-full" />
        </SkeletonRegion>
      )}
      {consent && (
        <>
          <ZapiStepNav
            consentAccepted={consent.accepted}
            paired={paired}
            hasConnections={connections.length > 0}
          />
          <div id={ZAPI_STEP_IDS.consent} className="scroll-mt-16">
            <ZapiConsentCard consent={consent} onAccepted={setConsent} />
          </div>
          <div id={ZAPI_STEP_IDS.pairing} className="scroll-mt-16">
            <ZapiPairingCard enabled={consent.accepted} onConnected={() => setPaired(true)} />
          </div>
          {consent.accepted && (
            <div id={ZAPI_STEP_IDS.groups} className="scroll-mt-16">
              <ZapiGroupsCard
                paired={paired}
                onConnected={(connection) => setConnections((current) => [connection, ...current])}
              />
            </div>
          )}
        </>
      )}
      {!planBlocked && (
        <div id={ZAPI_STEP_IDS.connected} className="scroll-mt-16">
          <ZapiConnectionsCard connections={connections} />
        </div>
      )}
      {limits && <ZapiLimitsCard limits={limits} />}
    </div>
  );
}
