"use client";

import { useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useFocusOnError } from "@/lib/use-focus-on-error";

import { usePairing } from "./use-pairing";

/** O QR chega como data URL; só imagem PNG/JPEG em base64 vira <img> (o backend já valida, aqui é a segunda trava). */
const QR_DATA_URL = /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/;

interface ZapiPairingCardProps {
  enabled: boolean;
  /** Número pareado: devolve o número conectado. */
  onConnected: (botPhone: string) => void;
}

/** Passo 2: QR Code para escanear em WhatsApp > Aparelhos conectados. Sem dados de provedor: a sessão é da plataforma. */
export function ZapiPairingCard({ enabled, onConnected }: Readonly<ZapiPairingCardProps>) {
  const t = useTranslations("Zapi");
  const [started, setStarted] = useState(false);
  const { result, error } = usePairing(started);
  const errorRef = useFocusOnError<HTMLDivElement>(error);

  // Avisa a tela uma vez por pareamento (o polling para ao conectar, então `result` não muda mais).
  useEffect(() => {
    if (result?.connected) {
      onConnected(result.botPhone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só reage ao resultado do pareamento
  }, [result]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">2. Conectar o número (QR Code)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Gere o QR Code e escaneie com o WhatsApp do número de divulgação.
        </p>
        <Button
          type="button"
          disabled={!enabled || started}
          aria-describedby={enabled ? undefined : "zapi-qr-reason"}
          onClick={() => setStarted(true)}
        >
          Gerar QR Code
        </Button>
        {!enabled && (
          <p id="zapi-qr-reason" className="text-muted-foreground">
            {t("qrNeedsConsent")}
          </p>
        )}

        {error && (
          <Alert ref={errorRef} tabIndex={-1} variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {result?.connected === false && QR_DATA_URL.test(result.qrCode) && (
          <div className="flex flex-col items-center gap-3 rounded-md border p-4 sm:flex-row">
            {/* data URL de imagem validada no backend (só PNG/JPEG em base64) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={result.qrCode}
              alt="QR Code para conectar o WhatsApp"
              width={224}
              height={224}
              className="size-56 rounded bg-white p-2"
            />
            <ol className="list-decimal space-y-1 ps-5">
              <li>Abra o WhatsApp no celular do número de divulgação.</li>
              <li>Toque em Configurações, depois em Aparelhos conectados.</li>
              <li>Toque em Conectar um aparelho e escaneie este QR Code.</li>
              <li>O QR Code se renova sozinho; aguarde a confirmação aqui.</li>
            </ol>
          </div>
        )}

        {result?.connected && (
          <Alert variant="success">
            <AlertDescription>Número conectado: {result.botPhone}</AlertDescription>
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
