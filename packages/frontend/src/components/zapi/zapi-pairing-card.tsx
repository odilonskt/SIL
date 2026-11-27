"use client";

import { useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { usePairing } from "./use-pairing";

interface ZapiPairingCardProps {
  enabled: boolean;
  /** Número pareado: devolve o número conectado. */
  onConnected: (botPhone: string) => void;
}

/** Passo 2: QR Code para escanear em WhatsApp > Aparelhos conectados. Sem dados de provedor: a sessão é da plataforma. */
export function ZapiPairingCard({ enabled, onConnected }: Readonly<ZapiPairingCardProps>) {
  const [started, setStarted] = useState(false);
  const { result, error } = usePairing(started);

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
        <Button type="button" disabled={!enabled || started} onClick={() => setStarted(true)}>
          Gerar QR Code
        </Button>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {result?.connected === false && (
          <div className="flex flex-col items-center gap-3 rounded-md border p-4 sm:flex-row">
            {/* data URL de imagem validada no backend (só PNG/JPEG em base64) */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={result.qrCode}
              alt="QR Code para conectar o WhatsApp"
              className="h-56 w-56 rounded bg-white p-2"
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
