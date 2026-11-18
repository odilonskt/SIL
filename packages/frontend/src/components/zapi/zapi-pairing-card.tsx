"use client";

import { useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

import { usePairing } from "./use-pairing";
import type { ZapiChannelAuth } from "./zapi-types";

const FIELDS: ReadonlyArray<{ name: keyof ZapiChannelAuth; label: string; secret?: boolean }> = [
  { name: "channelId", label: "ID do canal (Omni)" },
  { name: "secretKey", label: "Secret Key (Omni)", secret: true },
];

interface ZapiPairingCardProps {
  enabled: boolean;
  /** Canal pareado: devolve as credenciais (só em memória) e o número conectado. */
  onConnected: (auth: ZapiChannelAuth, botPhone: string) => void;
}

/** Passo 2: dados do canal no Omni Z-API e QR Code para escanear em WhatsApp > Aparelhos conectados. */
export function ZapiPairingCard({ enabled, onConnected }: Readonly<ZapiPairingCardProps>) {
  const [values, setValues] = useState<ZapiChannelAuth>({ channelId: "", secretKey: "" });
  const [activeAuth, setActiveAuth] = useState<ZapiChannelAuth | null>(null);
  const { result, error } = usePairing(activeAuth);

  // Avisa a tela uma vez por pareamento (o polling para ao conectar, então `result` não muda mais).
  useEffect(() => {
    if (result?.connected && activeAuth) {
      onConnected(activeAuth, result.botPhone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só reage ao resultado do pareamento
  }, [result]);

  const complete = FIELDS.every(({ name }) => values[name].trim() !== "");
  const start = () =>
    setActiveAuth({ channelId: values.channelId.trim(), secretKey: values.secretKey.trim() });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">2. Conectar o número (QR Code)</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Crie no painel do Omni Z-API um canal de <strong>WhatsApp por QR Code</strong> e informe o
          ID dele e a sua Secret Key (menu Segurança do Omni; você contrata e paga o Omni
          diretamente). A Secret Key dá acesso à sua conta no Omni: ela fica guardada criptografada
          e é usada só para este canal.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          {FIELDS.map(({ name, label, secret }) => (
            <div key={name} className="space-y-1">
              <Label htmlFor={`zapi-${name}`}>{label}</Label>
              <Input
                id={`zapi-${name}`}
                type={secret ? "password" : "text"}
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
