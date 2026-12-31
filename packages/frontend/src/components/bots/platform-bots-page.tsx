"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { ArrowLeft, Bot, Plus } from "lucide-react";
import Link from "next/link";

import { BotLogsSection } from "@/components/automations/bot-logs-section";
import type { SocialConnection } from "@/components/automations/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { HoverHint } from "@/components/ui/hover-hint";
import { LoadError } from "@/components/ui/load-error";
import { SkeletonList, SkeletonRegion } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { trackGa } from "@/lib/ga";

import { findBotChannel, type BotChannel } from "./bot-channels";
import { SilBotConnectDialog } from "./sil-bot-connect-dialog";

type ChannelPlatform = "TELEGRAM" | "DISCORD";

interface PlatformBotsPageProps {
  readonly platform: ChannelPlatform;
}

/**
 * Página de um canal (Telegram ou Discord): os bots desse canal, o teste de cada um, pausar/ativar, remover e o
 * log de envios. A lista vem filtrada do servidor (`?platform=`); a conexão e a regra de plano ficam lá também.
 */
export function PlatformBotsPage({ platform }: Readonly<PlatformBotsPageProps>): React.JSX.Element {
  const channel = findBotChannel(platform.toLowerCase()) as BotChannel;
  const Icon = channel.icon;
  const [connections, setConnections] = useState<SocialConnection[] | null>(null);
  const [error, setError] = useState("");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [removing, setRemoving] = useState<SocialConnection | null>(null);
  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string }>>(
    {}
  );

  const opener = useRef<HTMLElement | null>(null);
  const openForm = (event: React.MouseEvent<HTMLElement>) => {
    opener.current = event.currentTarget;
    setIsFormOpen(true);
  };

  const load = useCallback(async () => {
    setError("");
    try {
      const response = await api.get<SocialConnection[]>("/automation/connections", {
        params: { platform },
      });
      setConnections(response.data);
      return response.data;
    } catch (err) {
      setError(getApiErrorMessage(err, `Não foi possível carregar os bots de ${channel.title}`));
    }
  }, [platform, channel.title]);

  useEffect(() => {
    void load();
  }, [load]);

  const runAction = async (id: string, action: () => Promise<void>, fallback: string) => {
    setBusyId(id);
    setError("");
    try {
      await action();
      await load();
    } catch (err) {
      setError(getApiErrorMessage(err, fallback));
    } finally {
      setBusyId(null);
    }
  };

  const toggleActive = (connection: SocialConnection) =>
    runAction(
      connection.id,
      async () => {
        await api.put(`/automation/connections/${connection.id}`, {
          isActive: !connection.isActive,
        });
      },
      "Não foi possível alterar o bot"
    );

  const test = async (connection: SocialConnection) => {
    setBusyId(connection.id);
    try {
      const response = await api.post<{ ok: boolean; message: string }>(
        `/automation/bots/${connection.id}/test`
      );
      setTestResults((current) => ({ ...current, [connection.id]: response.data }));
    } catch (err) {
      setTestResults((current) => ({
        ...current,
        [connection.id]: { ok: false, message: getApiErrorMessage(err, "Erro ao testar o bot") },
      }));
    } finally {
      setBusyId(null);
    }
  };

  const confirmRemove = () => {
    if (!removing) {
      return;
    }
    const target = removing;
    setRemoving(null);
    void runAction(
      target.id,
      async () => {
        await api.delete(`/automation/connections/${target.id}`);
      },
      "Não foi possível remover o bot"
    );
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link
        href="/bots"
        className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Todos os canais
      </Link>

      <header className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className="flex size-12 shrink-0 items-center justify-center rounded-lg border border-border bg-muted"
          >
            <Icon className="size-6" />
          </span>
          <div className="space-y-1">
            <h2 className="text-2xl font-semibold tracking-tight">{channel.title}</h2>
            <p className="text-sm text-muted-foreground">{channel.description}</p>
          </div>
        </div>
        <HoverHint text={`Conecta um canal do ${channel.title} pelo bot do SIL.`}>
          <Button className="min-h-11" onClick={openForm}>
            <Plus aria-hidden="true" className="mr-2 size-4" />
            Conectar {channel.title}
          </Button>
        </HoverHint>
      </header>

      {error && <LoadError message={error} onRetry={() => void load()} />}

      <section aria-labelledby="platform-bots-title" className="space-y-3">
        <h2 id="platform-bots-title" className="text-lg font-semibold">
          Seus bots de {channel.title}
        </h2>

        {connections === null && !error && (
          <SkeletonRegion label="Carregando bots">
            <SkeletonList variant="divided" count={2} />
          </SkeletonRegion>
        )}

        {connections?.length === 0 && (
          <EmptyState
            icon={Bot}
            title={`Nenhum bot de ${channel.title} conectado ainda.`}
            description="Conecte um canal pelo bot do SIL para publicar."
            action={
              <Button variant="outline" className="min-h-11" onClick={openForm}>
                Conectar agora
              </Button>
            }
            as="h3"
          />
        )}

        {connections && connections.length > 0 && (
          <ul className="space-y-3">
            {connections.map((connection) => (
              <li key={connection.id}>
                <Card>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex flex-wrap items-center gap-2 text-base">
                      {connection.label}
                      <Badge variant={connection.isActive ? "default" : "outline"}>
                        {connection.isActive ? "Ativo" : "Pausado"}
                      </Badge>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 text-sm">
                    <div className="flex flex-wrap gap-2">
                      <HoverHint text="Confere o token e as permissões deste bot. Não publica nada.">
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-h-11"
                          disabled={busyId === connection.id}
                          onClick={() => void test(connection)}
                        >
                          Testar
                        </Button>
                      </HoverHint>
                      <HoverHint
                        text={
                          connection.isActive
                            ? "Pausa as publicações deste bot. Ele fica guardado e pode ser ativado de novo."
                            : "Volta a publicar com este bot a partir de agora."
                        }
                      >
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-h-11"
                          disabled={busyId === connection.id}
                          onClick={() => void toggleActive(connection)}
                        >
                          {connection.isActive ? "Pausar" : "Ativar"}
                        </Button>
                      </HoverHint>
                      <HoverHint text="Remove este bot da sua conta. Para usá-lo de novo, conecte-o outra vez.">
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-h-11"
                          disabled={busyId === connection.id}
                          onClick={() => setRemoving(connection)}
                        >
                          Remover
                        </Button>
                      </HoverHint>
                    </div>
                    {testResults[connection.id] && (
                      <p
                        role="status"
                        className={
                          testResults[connection.id].ok
                            ? "text-muted-foreground"
                            : "text-destructive"
                        }
                      >
                        {testResults[connection.id].message}
                      </p>
                    )}
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      {connections && connections.length > 0 && <BotLogsSection connections={connections} />}

      {isFormOpen && (
        <SilBotConnectDialog
          platform={platform}
          returnFocusTo={opener}
          onClose={() => {
            setIsFormOpen(false);
            // Telegram e Discord conectam dentro do bot, fora do navegador: conta quando a lista cresce ao fechar.
            void load().then((list) => {
              if (list && connections && list.length > connections.length) {
                trackGa({
                  name: "connect_channel",
                  params: { channel_type: platform.toLowerCase() },
                });
              }
            });
          }}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        title="Remover este bot?"
        description={`"${removing?.label ?? ""}" deixa de publicar por este canal.`}
        confirmLabel="Remover"
        destructive
        onConfirm={confirmRemove}
        onCancel={() => setRemoving(null)}
      />
    </div>
  );
}
