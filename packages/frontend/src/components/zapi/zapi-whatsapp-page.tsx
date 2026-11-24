"use client";

import { useEffect, useState } from "react";

import Link from "next/link";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { getApiErrorMessage } from "@/lib/errors";

import { zapiApi } from "./zapi-api";
import { ZapiConnectionsCard } from "./zapi-connections-card";
import { ZapiConsentCard } from "./zapi-consent-card";
import { ZapiGroupsCard } from "./zapi-groups-card";
import { ZapiLimitsCard } from "./zapi-limits-card";
import { ZapiPairingCard } from "./zapi-pairing-card";
import type { ZapiConnection, ZapiConsent, ZapiChannelAuth, ZapiLimits } from "./zapi-types";

/**
 * Tela "WhatsApp em grupos (Z-API)": termo de risco, QR Code, grupo e conexões. Só orquestra os cartões; as regras
 * (bot admin, só-admin-fala, limites) ficam no backend. As credenciais da instância vivem só em memória.
 */
export function ZapiWhatsappPage(): React.JSX.Element {
  const [consent, setConsent] = useState<ZapiConsent | null>(null);
  const [limits, setLimits] = useState<ZapiLimits | null>(null);
  const [connections, setConnections] = useState<ZapiConnection[]>([]);
  const [auth, setAuth] = useState<ZapiChannelAuth | null>(null);
  const [error, setError] = useState("");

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
        if (!cancelled) {
          setError(getApiErrorMessage(err, "Erro ao carregar a conexão com o WhatsApp"));
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <p className="text-sm text-muted-foreground">
        Prefere um bot pronto?{" "}
        <Link href="/bots/prontos" className="underline underline-offset-4">
          Veja os bots do seu plano
        </Link>
        .
      </p>
      {consent && <ZapiConsentCard consent={consent} onAccepted={setConsent} />}
      <ZapiPairingCard
        enabled={consent?.accepted === true}
        onConnected={(connectedAuth) => setAuth(connectedAuth)}
      />
      {consent?.accepted && (
        <ZapiGroupsCard
          auth={auth}
          onConnected={(connection) => setConnections((current) => [connection, ...current])}
        />
      )}
      <ZapiConnectionsCard
        connections={connections}
        onRemoved={(id) => setConnections((current) => current.filter((c) => c.id !== id))}
      />
      {limits && <ZapiLimitsCard limits={limits} />}
    </div>
  );
}
