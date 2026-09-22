"use client";

import { useState } from "react";

import { Copy } from "lucide-react";

import { useAuth } from "@/components/auth/auth-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

interface SetupResponse {
  otpauthUrl: string;
  qrCodeDataUrl: string;
}

interface EnableResponse {
  message: string;
  backupCodes: string[];
}

export function TwoFactorCard() {
  const { user, updateUser } = useAuth();
  const [setupData, setSetupData] = useState<SetupResponse | null>(null);
  const [code, setCode] = useState("");
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [copied, setCopied] = useState(false);
  const [showDisableForm, setShowDisableForm] = useState(false);
  const [password, setPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  const enabled = !!user?.twoFactorEnabled;

  const startSetup = async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await api.post<SetupResponse>("/auth/2fa/setup");
      setSetupData(response.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao gerar o código de ativação"));
    } finally {
      setIsLoading(false);
    }
  };

  const confirmEnable = async (): Promise<void> => {
    // sonarjs/null-dereference misfires on useState-derived string bindings
    // regardless of their inferred (non-nullable) type; `code` is `string`.
    // eslint-disable-next-line sonarjs/null-dereference
    if (!code.trim()) {
      setError("Informe o código do app autenticador");
      return;
    }

    setIsLoading(true);
    setError("");
    try {
      const response = await api.post<EnableResponse>("/auth/2fa/enable", {
        code: code.trim(),
      });
      setBackupCodes(response.data.backupCodes);
      setSetupData(null);
      setCode("");
      updateUser({ twoFactorEnabled: true });
    } catch (err) {
      setError(getApiErrorMessage(err, "Código inválido"));
    } finally {
      setIsLoading(false);
    }
  };

  const confirmDisable = async () => {
    if (!password) {
      setError("Informe sua senha para desativar o 2FA");
      return;
    }

    setIsLoading(true);
    setError("");
    try {
      await api.post("/auth/2fa/disable", { password });
      updateUser({ twoFactorEnabled: false });
      setShowDisableForm(false);
      setPassword("");
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao desativar o 2FA"));
    } finally {
      setIsLoading(false);
    }
  };

  const copyBackupCodes = async () => {
    if (!backupCodes) {
      return;
    }
    try {
      await navigator.clipboard.writeText(backupCodes.join("\n"));
      setCopied(true);
    } catch {
      // Sem permissão de clipboard — o usuário pode selecionar o texto manualmente.
    }
  };

  let disableSection: React.JSX.Element;
  if (showDisableForm) {
    disableSection = (
      <div className="space-y-3">
        <div>
          <Label htmlFor="disablePassword" className="mb-2 block text-sm font-medium">
            Confirme sua senha para desativar
          </Label>
          <Input
            id="disablePassword"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={isLoading}
          />
        </div>
        <div className="flex gap-2">
          <Button
            variant="destructive"
            onClick={() => {
              void confirmDisable();
            }}
            disabled={isLoading}
          >
            {isLoading ? "Desativando..." : "Desativar 2FA"}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setShowDisableForm(false);
              setPassword("");
              setError("");
            }}
            disabled={isLoading}
          >
            Cancelar
          </Button>
        </div>
      </div>
    );
  } else {
    disableSection = (
      <Button variant="outline" onClick={() => setShowDisableForm(true)}>
        Desativar 2FA
      </Button>
    );
  }

  let content: React.JSX.Element;
  if (backupCodes) {
    content = (
      <Alert>
        <AlertDescription className="space-y-3">
          <p className="font-medium">
            2FA ativado! Guarde estes códigos de backup — cada um funciona uma única vez e eles não
            serão mostrados novamente.
          </p>
          <ul className="grid grid-cols-2 gap-2">
            {backupCodes.map((backupCode) => (
              <li
                key={backupCode}
                className="rounded bg-muted px-2 py-1 text-center font-mono text-xs"
              >
                {backupCode}
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-between">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void copyBackupCodes();
              }}
            >
              <Copy className="mr-2 h-3.5 w-3.5" />
              {copied ? "Copiado!" : "Copiar códigos"}
            </Button>
            <Button size="sm" onClick={() => setBackupCodes(null)}>
              Concluir
            </Button>
          </div>
        </AlertDescription>
      </Alert>
    );
  } else if (setupData) {
    content = (
      <>
        <p className="text-sm text-muted-foreground">
          Escaneie o QR code com seu app autenticador (Google Authenticator, Authy, 1Password, etc.)
          e digite o código gerado para confirmar a ativação.
        </p>
        <div className="flex justify-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- data: URL gerada dinamicamente pelo backend, não passível de otimização do next/image */}
          <img
            src={setupData.qrCodeDataUrl}
            alt="QR code para configurar a autenticação de dois fatores"
            width={192}
            height={192}
            className="h-48 w-48 rounded-md border border-border"
          />
        </div>
        <div>
          <Label htmlFor="twoFactorCode" className="mb-2 block text-sm font-medium">
            Código do app autenticador
          </Label>
          <Input
            id="twoFactorCode"
            inputMode="numeric"
            placeholder="000000"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            disabled={isLoading}
          />
        </div>
        <div className="flex gap-2">
          <Button
            onClick={() => {
              void confirmEnable();
            }}
            disabled={isLoading}
          >
            {isLoading ? "Confirmando..." : "Confirmar ativação"}
          </Button>
          <Button
            variant="outline"
            onClick={() => {
              setSetupData(null);
              setCode("");
              setError("");
            }}
            disabled={isLoading}
          >
            Cancelar
          </Button>
        </div>
      </>
    );
  } else if (enabled) {
    content = (
      <>
        <p className="text-sm text-muted-foreground">
          A autenticação em duas etapas está ativada na sua conta.
        </p>
        {disableSection}
      </>
    );
  } else {
    content = (
      <>
        <p className="text-sm text-muted-foreground">
          Adicione uma camada extra de segurança exigindo um código do seu app autenticador a cada
          login.
        </p>
        <Button
          onClick={() => {
            void startSetup();
          }}
          disabled={isLoading}
        >
          {isLoading ? "Gerando..." : "Ativar 2FA"}
        </Button>
      </>
    );
  }

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-lg">Autenticação em duas etapas</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {content}
      </CardContent>
    </Card>
  );
}
