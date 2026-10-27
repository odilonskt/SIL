"use client";

import { useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

interface StatusResponse {
  linked: boolean;
}

interface LinkCodeResponse {
  command: string;
  expiresInMinutes: number;
}

export function DiscordLinkCard() {
  const [linked, setLinked] = useState<boolean | null>(null);
  const [linkCommand, setLinkCommand] = useState<LinkCodeResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<StatusResponse>("/discord-bot/status")
      .then((res) => setLinked(res.data.linked))
      .catch(() => setLinked(false));
  }, []);

  const generateCode = async () => {
    setIsLoading(true);
    setError("");
    try {
      const res = await api.post<LinkCodeResponse>("/discord-bot/link-code");
      setLinkCommand(res.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao gerar o código de conexão"));
    } finally {
      setIsLoading(false);
    }
  };

  const copyCommand = async () => {
    if (!linkCommand) {
      return;
    }
    try {
      await navigator.clipboard.writeText(linkCommand.command);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Sem permissão de clipboard — o comando já está visível pra copiar manualmente.
    }
  };

  const disconnect = async (): Promise<void> => {
    setIsLoading(true);
    setError("");
    try {
      await api.post("/discord-bot/unlink");
      setLinked(false);
      setLinkCommand(null);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao desconectar"));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-lg">Bot do Discord</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {linked === null && <Skeleton className="h-10 rounded-md" />}

        {linked === true && (
          <>
            <p className="text-sm text-muted-foreground">
              Sua conta está conectada ao bot. Use /logs direto no servidor do Discord.
            </p>
            <Button variant="outline" onClick={() => void disconnect()} disabled={isLoading}>
              {isLoading ? "Desconectando..." : "Desconectar"}
            </Button>
          </>
        )}

        {linked === false && linkCommand && (
          <>
            <p className="text-sm text-muted-foreground">
              No servidor do Discord onde o bot está, rode este comando (expira em{" "}
              {linkCommand.expiresInMinutes} minutos):
            </p>
            <div className="flex items-center gap-2">
              <code className="block flex-1 break-all rounded-md bg-muted px-3 py-2 text-sm font-medium">
                {linkCommand.command}
              </code>
              <Button variant="outline" size="sm" onClick={() => void copyCommand()}>
                {copied ? "Copiado!" : "Copiar"}
              </Button>
            </div>
          </>
        )}

        {linked === false && !linkCommand && (
          <>
            <p className="text-sm text-muted-foreground">
              Conecte sua conta ao nosso bot do Discord pra ver logs de automação direto no servidor
              (requer papel de administrador ou analista).
            </p>
            <Button onClick={() => void generateCode()} disabled={isLoading}>
              {isLoading ? "Gerando..." : "Conectar Discord"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
