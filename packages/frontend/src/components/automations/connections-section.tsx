"use client";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";
import { Plus } from "lucide-react";
import { useState } from "react";
import { ConnectionFormDialog } from "./connection-form-dialog";
import { PLATFORM_LABEL, type SocialConnection } from "./types";

interface ConnectionsSectionProps {
  connections: SocialConnection[];
  onChanged: () => void;
}

export function ConnectionsSection({ connections, onChanged }: ConnectionsSectionProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [error, setError] = useState("");
  const [pendingId, setPendingId] = useState<string | null>(null);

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

  const handleRemove = async (connection: SocialConnection) => {
    if (!window.confirm(`Desconectar "${connection.label}"? Automações que usam esse canal vão parar de funcionar.`)) {
      return;
    }
    setError("");
    try {
      await api.delete(`/automation/connections/${connection.id}`);
      onChanged();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao desconectar o canal"));
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="text-lg">Canais conectados</CardTitle>
        <Button variant="outline" size="sm" onClick={() => setIsFormOpen(true)}>
          <Plus className="mr-2 h-4 w-4" />
          Conectar canal
        </Button>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {connections.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhum canal conectado ainda.</p>
        ) : (
          <ul className="divide-y divide-border rounded-md border">
            {connections.map((connection) => (
              <li
                key={connection.id}
                className="flex flex-col gap-2 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{connection.label}</span>
                    <Badge variant="outline">{PLATFORM_LABEL[connection.platform]}</Badge>
                    {!connection.isActive && <Badge variant="secondary">Pausado</Badge>}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={pendingId === connection.id}
                    onClick={() => handleToggleActive(connection)}
                  >
                    {connection.isActive ? "Pausar" : "Reativar"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="text-destructive hover:text-destructive"
                    disabled={pendingId === connection.id}
                    onClick={() => handleRemove(connection)}
                  >
                    Desconectar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>

      <ConnectionFormDialog
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        onCreated={() => onChanged()}
      />
    </Card>
  );
}
