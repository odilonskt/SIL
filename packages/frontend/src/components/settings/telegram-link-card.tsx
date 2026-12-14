"use client";

import { useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { safeHttpsUrl } from "@/lib/safe-redirect";

interface StatusResponse {
  linked: boolean;
}

interface LinkCodeResponse {
  deepLink: string;
  expiresInMinutes: number;
}

export function TelegramLinkCard() {
  const [linked, setLinked] = useState<boolean | null>(null);
  const [deepLink, setDeepLink] = useState<LinkCodeResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get<StatusResponse>("/telegram-bot/status")
      .then((res) => setLinked(res.data.linked))
      .catch(() => setLinked(false));
  }, []);

  const generateLink = async () => {
    setIsLoading(true);
    setError("");
    try {
      const res = await api.post<LinkCodeResponse>("/telegram-bot/link-code");
      setDeepLink(res.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao gerar o link de conexão"));
    } finally {
      setIsLoading(false);
    }
  };

  const disconnect = async (): Promise<void> => {
    setIsLoading(true);
    setError("");
    try {
      await api.post("/telegram-bot/unlink");
      setLinked(false);
      setDeepLink(null);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao desconectar"));
    } finally {
      setIsLoading(false);
    }
  };

  const telegramHref = safeHttpsUrl(deepLink?.deepLink, ["t.me"]);

  return (
    <Card className="mt-6">
      <CardHeader>
        <CardTitle className="text-lg">Bot do Telegram</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {linked === null && <Skeleton className="h-10" />}

        {linked === true && (
          <>
            <p className="text-sm text-muted-foreground">
              Sua conta está conectada ao bot. Use /gerarlink e /stats direto no Telegram.
            </p>
            <Button variant="outline" onClick={() => void disconnect()} disabled={isLoading}>
              {isLoading ? "Desconectando..." : "Desconectar"}
            </Button>
          </>
        )}

        {linked === false && deepLink && telegramHref && (
          <>
            <p className="text-sm text-muted-foreground">
              Abra este link no Telegram pra conectar sua conta (expira em{" "}
              {deepLink.expiresInMinutes} minutos):
            </p>
            <a
              href={telegramHref}
              target="_blank"
              rel="noreferrer"
              className="block break-all text-sm font-medium text-foreground underline underline-offset-4 hover:no-underline"
            >
              {deepLink.deepLink}
            </a>
          </>
        )}

        {linked === false && (!deepLink || !telegramHref) && (
          <>
            {deepLink && (
              <p role="status" className="text-sm text-muted-foreground">
                Não foi possível gerar um link seguro. Tente gerar de novo.
              </p>
            )}
            <p className="text-sm text-muted-foreground">
              Conecte sua conta ao nosso bot do Telegram pra gerar links de afiliado e ver
              estatísticas direto no chat.
            </p>
            <Button onClick={() => void generateLink()} disabled={isLoading}>
              {isLoading ? "Gerando..." : "Conectar Telegram"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
