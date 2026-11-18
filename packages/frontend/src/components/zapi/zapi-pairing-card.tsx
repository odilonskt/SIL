"use client";

import { useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { usePairing } from "./use-pairing";
import type { ZapiInstanceAuth } from "./zapi-types";

const FIELDS: ReadonlyArray<{ name: keyof ZapiInstanceAuth; label: string }> = [
  { name: "instanceId", label: "Instance ID" },
  { name: "token", label: "Token da instância" },
  { name: "clientToken", label: "Client-Token" },
];

interface ZapiPairingCardProps {
  enabled: boolean;
  /** Instância pareada: devolve as credenciais (só em memória) e o número do bot. */
  onConnected: (auth: ZapiInstanceAuth, botPhone: string) => void;
}

/** Passo 2: credenciais da instância e QR Code para escanear em WhatsApp > Aparelhos conectados. */
export function ZapiPairingCard({ enabled, onConnected }: Readonly<ZapiPairingCardProps>) {
  const [values, setValues] = useState<ZapiInstanceAuth>({
    instanceId: "",
    token: "",
    clientToken: "",
  });
  const [activeAuth, setActiveAuth] = useState<ZapiInstanceAuth | null>(null);
  const { result, error } = usePairing(activeAuth);

  // Avisa a tela uma vez por pareamento (o polling para ao conectar, então `result` não muda mais).
  useEffect(() => {
    if (result?.connected && activeAuth) {
      onConnected(activeAuth, result.botPhone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só reage ao resultado do pareamento
  }, [result]);

  const complete = FIELDS.every(({ name }) => values[name].trim() !== "");
  const start = () => {
    setActiveAuth({
      instanceId: values.instanceId.trim(),
      token: values.token.trim(),
      clientToken: values.clientToken.trim(),
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">2. Conectar o número (QR Code)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Informe os dados da sua instância no painel da Z-API (você contrata e paga a Z-API
          diretamente). Eles ficam guardados criptografados e só ao conectar um grupo.
        </p>
        <div className="grid gap-3 sm:grid-cols-3">
          {FIELDS.map(({ name, label }) => (
            <div key={name} className="space-y-1">
              <Label htmlFor={`zapi-${name}`}>{label}</Label>
              <Input
                id={`zapi-${name}`}
                autoComplete="off"
                disabled={!enabled}
                value={values[name]}
                onChange={(event) =>
                  setValues((current) => ({ ...current, [name]: event.target.value }))
                }
              />
            </div>
          ))}
        </div>
        <Button type="button" disabled={!enabled || !complete} onClick={start}>
          {activeAuth ? "Gerar novo QR Code" : "Gerar QR Code"}
        </Button>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {result?.connected === false && "qrCode" in result && (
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

        {result?.connected === false && "passkeyRequired" in result && (
          <Alert variant="warning">
            <AlertDescription>
              Este aparelho exige Passkey. Conclua a conexão pelo painel da Z-API e volte aqui.
            </AlertDescription>
          </Alert>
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
