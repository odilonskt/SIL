"use client";

import { useCallback, useEffect, useState } from "react";

import { Copy, KeyRound } from "lucide-react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SkeletonList } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import type { ApiKey, ApiKeyWriteAccess, CreatedApiKey } from "./types";

const WRITE_OPTIONS: ReadonlyArray<{ value: ApiKeyWriteAccess; label: string; badge?: string }> = [
  { value: "NONE", label: "Só ler produtos, links e métricas" },
  { value: "DRAFT", label: "Ler e criar rascunhos, que você aprova", badge: "Cria rascunhos" },
  { value: "PUBLISH", label: "Ler e publicar sem aprovação", badge: "Publica sozinha" },
];

export function ApiKeysSection() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [writeAccess, setWriteAccess] = useState<ApiKeyWriteAccess>("NONE");
  const [isCreating, setIsCreating] = useState(false);
  const [justCreated, setJustCreated] = useState<CreatedApiKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [revoking, setRevoking] = useState<ApiKey | null>(null);
  const [isRevoking, setIsRevoking] = useState(false);

  const loadKeys = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const response = await api.get<ApiKey[]>("/api-keys");
      setKeys(response.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar chaves de API"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const handleCreate = async () => {
    if (!name.trim()) {
      setError("Dê um nome pra essa chave");
      return;
    }

    setIsCreating(true);
    setError("");
    setCopied(false);
    try {
      const response = await api.post<CreatedApiKey>("/api-keys", {
        name: name.trim(),
        writeAccess,
      });
      setJustCreated(response.data);
      setName("");
      setWriteAccess("NONE");
      await loadKeys();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao criar a chave de API"));
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopy = async () => {
    if (!justCreated) {
      return;
    }
    try {
      await navigator.clipboard.writeText(justCreated.key);
      setCopied(true);
    } catch {
      // Sem permissão de clipboard — o usuário pode selecionar o texto manualmente.
    }
  };

  const handleRevoke = async (key: ApiKey) => {
    setIsRevoking(true);
    setError("");
    try {
      await api.delete(`/api-keys/${key.id}`);
      await loadKeys();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao revogar a chave"));
    } finally {
      setIsRevoking(false);
      setRevoking(null);
    }
  };

  const renderKeysList = () => {
    if (isLoading) {
      return <SkeletonList count={2} variant="divided" />;
    }

    if (keys.length === 0) {
      return <p className="text-sm text-muted-foreground">Nenhuma chave de API criada ainda.</p>;
    }

    return (
      <ul className="divide-y divide-border rounded-md border">
        {keys.map((key) => {
          const badge = WRITE_OPTIONS.find((option) => option.value === key.writeAccess)?.badge;
          const isRevoked = Boolean(key.revokedAt);
          const isExpired = key.expiresAt ? new Date(key.expiresAt) < new Date() : false;
          return (
            <li
              key={key.id}
              className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <KeyRound className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
                  <span className="font-medium">{key.name}</span>
                  {badge && <Badge variant="secondary">{badge}</Badge>}
                  {isRevoked && <Badge variant="destructive">Revogada</Badge>}
                  {!isRevoked && isExpired && <Badge variant="outline">Expirada</Badge>}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {key.keyPrefix}••••••••• · {key.requestsCount} requisições ·{" "}
                  {key.lastUsedAt
                    ? `último uso em ${new Date(key.lastUsedAt).toLocaleDateString("pt-BR")}`
                    : "nunca usada"}
                </p>
              </div>
              {!isRevoked && (
                <Button
                  variant="outline"
                  size="sm"
                  className="shrink-0 text-destructive hover:text-destructive"
                  onClick={() => setRevoking(key)}
                >
                  Revogar
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Chaves de API</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Use uma chave de API pra acessar a plataforma programaticamente. A chave completa só
          aparece uma vez, no momento da criação.
        </p>

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {justCreated && (
          <Alert>
            <AlertDescription className="space-y-2">
              <p className="font-medium">
                Chave criada! Copie agora — ela não será mostrada novamente.
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 overflow-x-auto rounded bg-muted px-2 py-1 text-xs">
                  {justCreated.key}
                </code>
                <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
                  <Copy className="mr-2 h-3.5 w-3.5" />
                  {copied ? "Copiado!" : "Copiar"}
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Label htmlFor="keyName" className="mb-2 block text-sm font-medium">
              Nome da chave
            </Label>
            <Input
              id="keyName"
              placeholder="Ex.: Integração n8n"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isCreating}
            />
          </div>
          <Button onClick={() => void handleCreate()} disabled={isCreating}>
            {isCreating ? "Criando..." : "Criar chave"}
          </Button>
        </div>

        <fieldset className="space-y-1" disabled={isCreating}>
          <legend className="mb-1 text-sm font-medium">O que essa chave pode fazer</legend>
          {WRITE_OPTIONS.map((option) => (
            <label key={option.value} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="radio"
                name="writeAccess"
                value={option.value}
                checked={writeAccess === option.value}
                onChange={() => setWriteAccess(option.value)}
                className="size-4 accent-primary"
              />
              {option.label}
            </label>
          ))}
        </fieldset>
        {writeAccess === "PUBLISH" && (
          <Alert variant="destructive">
            <AlertDescription>
              A IA vai enviar mensagens para os seus canais sem você conferir, e não dá para
              desfazer. Um texto escondido na descrição de um produto pode tentar induzir isso.
            </AlertDescription>
          </Alert>
        )}

        {renderKeysList()}
      </CardContent>

      <ConfirmDialog
        open={revoking !== null}
        title="Revogar chave"
        description={`Revogar a chave "${revoking?.name ?? ""}"? Essa ação não pode ser desfeita.`}
        confirmLabel="Revogar"
        destructive
        isPending={isRevoking}
        onConfirm={() => {
          if (revoking) {
            void handleRevoke(revoking);
          }
        }}
        onCancel={() => setRevoking(null)}
      />
    </Card>
  );
}
