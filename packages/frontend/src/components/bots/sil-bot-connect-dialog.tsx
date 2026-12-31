"use client";

import { useState, type RefObject } from "react";

import Link from "next/link";

import { DiscordLinkCard } from "@/components/settings/discord-link-card";
import { TelegramLinkCard } from "@/components/settings/telegram-link-card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { safeHttpsUrl } from "@/lib/safe-redirect";

interface ConnectCodeResponse {
  command: string;
  expiresInMinutes: number;
  /** Só no Discord: link para adicionar o bot ao servidor. */
  inviteUrl?: string;
  /** Só no Telegram: nome de usuário do bot, sem @. */
  botUsername?: string;
}

const BOTS = {
  TELEGRAM: {
    endpoint: "/telegram-bot/connect-code",
    title: "Conectar grupo ou canal do Telegram",
    place: "no grupo ou canal",
    addBot: "Adicione o bot ao grupo ou canal como administrador, para ele poder publicar.",
    LinkCard: TelegramLinkCard,
  },
  DISCORD: {
    endpoint: "/discord-bot/connect-code",
    title: "Conectar canal do Discord",
    place: "no canal que vai receber as publicações",
    addBot:
      "Adicione o bot ao seu servidor. No canal, ele precisa ver, enviar mensagens e inserir links.",
    LinkCard: DiscordLinkCard,
  },
} as const;

/** Conecta grupo ou canal pelo bot do SIL (BR-CHAN-019): o usuário não cria bot nem cola token. */
export function SilBotConnectDialog({
  platform,
  onClose,
  returnFocusTo,
}: Readonly<{
  platform: keyof typeof BOTS;
  onClose: () => void;
  returnFocusTo: RefObject<HTMLElement | null>;
}>) {
  const { endpoint, title, place, addBot, LinkCard } = BOTS[platform];
  const [code, setCode] = useState<ConnectCodeResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const inviteHref = safeHttpsUrl(code?.inviteUrl, ["discord.com", "discord.gg"]);

  const generate = async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await api.post<ConnectCodeResponse>(endpoint);
      setCode(response.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Não foi possível gerar o comando"));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusTo.current?.focus();
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Você usa o bot do SIL. Não precisa criar bot nem colar token. Seu plano precisa incluir
            canais conectados.{" "}
            <Link href="/settings/billing" className="underline underline-offset-4">
              Ver meu plano
            </Link>
          </DialogDescription>
        </DialogHeader>

        <ol className="space-y-6 text-sm">
          <li className="space-y-2">
            <h3 className="font-semibold">1. Gere o comando de conexão</h3>
            {error && (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {code ? (
              <p className="text-muted-foreground">
                Comando gerado. Expira em {code.expiresInMinutes} minutos.
              </p>
            ) : (
              <Button variant="outline" onClick={() => void generate()} disabled={isLoading}>
                {isLoading ? "Gerando..." : "Gerar comando"}
              </Button>
            )}
          </li>
          <li className="space-y-2">
            <h3 className="font-semibold">2. Adicione o bot</h3>
            <p className="text-muted-foreground">
              {addBot}
              {code?.botUsername && ` O bot é @${code.botUsername}.`}
            </p>
            {inviteHref && (
              <a
                href={inviteHref}
                target="_blank"
                rel="noreferrer"
                className="inline-block font-medium underline underline-offset-4"
              >
                Adicionar o bot ao servidor
              </a>
            )}
          </li>
          <li>
            <h3 className="font-semibold">3. Vincule sua conta, se ainda não vinculou</h3>
            <LinkCard />
          </li>
          {code && (
            <li className="space-y-2">
              <h3 className="font-semibold">4. Envie o comando {place}</h3>
              <code dir="ltr" className="block break-all rounded-lg border bg-muted p-3">
                {code.command}
              </code>
              <CopyButton
                value={code.command}
                label="Copiar comando"
                copiedText="Copiado!"
                failedText="Não foi possível copiar. Selecione o texto."
                showCopied
              />
            </li>
          )}
        </ol>

        <Button onClick={onClose}>{code ? "Já enviei o comando" : "Fechar"}</Button>
      </DialogContent>
    </Dialog>
  );
}
