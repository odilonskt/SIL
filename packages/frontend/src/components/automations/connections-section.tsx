"use client";

import { useState } from "react";

import { MoreHorizontal, Plug, Plus } from "lucide-react";
import dynamic from "next/dynamic";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { BrandMark, getChannelLogo } from "@/components/ui/brand-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/ui/empty-state";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { safeExternalRedirect } from "@/lib/safe-redirect";

import { TikTokShopPanel } from "./tiktok-shop-panel";
import { PLATFORM_LABEL, type SocialConnection } from "./types";

// O formulário (react-hook-form + zod + seletor) só pesa quando o usuário clica em "Conectar canal".
const ConnectionFormDialog = dynamic(() =>
  import("./connection-form-dialog").then((m) => m.ConnectionFormDialog)
);

interface ConnectionsSectionProps {
  readonly connections: SocialConnection[];
  readonly onChanged: () => void;
}

export function ConnectionsSection({ connections, onChanged }: ConnectionsSectionProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [isConnectingTikTok, setIsConnectingTikTok] = useState(false);
  const [removing, setRemoving] = useState<SocialConnection | null>(null);
  const [isRemoving, setIsRemoving] = useState(false);

  const handleConnectTikTokShop = async () => {
    setIsConnectingTikTok(true);
    setError("");
    try {
      const response = await api.get<{ authorizeUrl: string }>("/automation/tiktok/connect");
      window.location.href = safeExternalRedirect(response.data.authorizeUrl);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao iniciar a conexão com o TikTok Shop"));
      setIsConnectingTikTok(false);
    }
  };

  const handleToggleActive = async (connection: SocialConnection) => {
    setPendingId(connection.id);
    setError("");
    try {
      await api.put(`/automation/connections/${connection.id}`, {
        isActive: !connection.isActive,
      });
      onChanged();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao atualizar o canal"));
    } finally {
      setPendingId(null);
    }
  };

  const [testResults, setTestResults] = useState<Record<string, { ok: boolean; message: string }>>(
    {}
  );

  const handleTest = async (connection: SocialConnection) => {
    setPendingId(connection.id);
    setError("");
    try {
      const response = await api.post<{ ok: boolean; message: string }>(
        `/automation/bots/${connection.id}/test`
      );
      setTestResults((current) => ({ ...current, [connection.id]: response.data }));
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao testar o canal"));
    } finally {
      setPendingId(null);
    }
  };

  const handleRemove = async (connection: SocialConnection) => {
    setIsRemoving(true);
    setError("");
    try {
      await api.delete(`/automation/connections/${connection.id}`);
      onChanged();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao desconectar o canal"));
    } finally {
      setIsRemoving(false);
      setRemoving(null);
    }
  };

  return (
    <Card id="connections">
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-lg">Canais conectados</CardTitle>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={isConnectingTikTok}
            onClick={() => {
              void handleConnectTikTokShop();
            }}
          >
            {isConnectingTikTok ? "Redirecionando..." : "Conectar TikTok Shop"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => setIsFormOpen(true)}>
            <Plus className="me-2 h-4 w-4" aria-hidden="true" />
            Conectar canal
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {connections.length === 0 ? (
          <EmptyState
            icon={Plug}
            title="Nenhum canal conectado ainda."
            description="Conecte um canal para as automações terem onde publicar."
            as="h3"
            className="border-0"
          />
        ) : (
          <ul className="divide-y divide-border rounded-md border">
            {connections.map((connection) => (
              <li
                key={connection.id}
                className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <BrandMark
                      name={PLATFORM_LABEL[connection.platform]}
                      src={getChannelLogo(connection.platform)}
                      size={24}
                    />
                    <span className="font-medium">{connection.label}</span>
                    <Badge variant="outline">{PLATFORM_LABEL[connection.platform]}</Badge>
                    {!connection.isActive && <Badge variant="secondary">Pausado</Badge>}
                  </div>
                  {testResults[connection.id] && (
                    <p
                      className={
                        testResults[connection.id].ok
                          ? "mt-1 text-xs text-muted-foreground"
                          : "mt-1 text-xs text-destructive"
                      }
                    >
                      {testResults[connection.id].message}
                    </p>
                  )}
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      size="sm"
                      aria-label={`Ações de ${connection.label}`}
                      disabled={pendingId === connection.id}
                    >
                      Ações
                      <MoreHorizontal className="ms-2 h-4 w-4" aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem
                      disabled={pendingId === connection.id}
                      onClick={() => {
                        void handleTest(connection);
                      }}
                    >
                      Testar
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      disabled={pendingId === connection.id}
                      onClick={() => {
                        void handleToggleActive(connection);
                      }}
                    >
                      {connection.isActive ? "Pausar" : "Reativar"}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      disabled={pendingId === connection.id}
                      onClick={() => setRemoving(connection)}
                    >
                      Desconectar
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}

        {connections
          .filter((connection) => connection.platform === "TIKTOK_SHOP")
          .map((connection) => (
            <TikTokShopPanel key={connection.id} connection={connection} />
          ))}
      </CardContent>

      {isFormOpen && (
        <ConnectionFormDialog
          open
          onOpenChange={setIsFormOpen}
          onCreated={() => onChanged()}
          onStepClosed={onChanged}
        />
      )}

      <ConfirmDialog
        open={removing !== null}
        title="Desconectar canal"
        description={`Desconectar "${removing?.label ?? ""}"? Automações que usam esse canal vão parar de funcionar.`}
        confirmLabel="Desconectar"
        destructive
        isPending={isRemoving}
        onConfirm={() => {
          if (removing) {
            void handleRemove(removing);
          }
        }}
        onCancel={() => setRemoving(null)}
      />
    </Card>
  );
}
