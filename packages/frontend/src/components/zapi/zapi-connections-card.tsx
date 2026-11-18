"use client";

import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getApiErrorMessage } from "@/lib/errors";

import { zapiApi } from "./zapi-api";
import type { VerifyResult, ZapiConnection } from "./zapi-types";

interface ZapiConnectionsCardProps {
  connections: ZapiConnection[];
  onRemoved: (id: string) => void;
}

/** Grupos já conectados: reconferir (bot ainda admin? grupo ainda só-admin?) e remover. */
export function ZapiConnectionsCard({
  connections,
  onRemoved,
}: Readonly<ZapiConnectionsCardProps>) {
  const [results, setResults] = useState<Record<string, VerifyResult>>({});
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const run = async (id: string, action: () => Promise<void>, fallback: string) => {
    setBusyId(id);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(getApiErrorMessage(err, fallback));
    } finally {
      setBusyId(null);
    }
  };

  const verify = (id: string) =>
    run(
      id,
      async () => {
        const result = await zapiApi.verifyConnection(id);
        setResults((current) => ({ ...current, [id]: result }));
      },
      "Não foi possível verificar o grupo"
    );

  const remove = (id: string) =>
    run(
      id,
      async () => {
        await zapiApi.removeConnection(id);
        onRemoved(id);
      },
      "Não foi possível remover a conexão"
    );

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Grupos conectados</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        {connections.length === 0 && (
          <p className="text-muted-foreground">Nenhum grupo conectado pela Z-API ainda.</p>
        )}
        {connections.map((connection) => {
          const result = results[connection.id];
          return (
            <div key={connection.id} className="space-y-2 rounded-md border p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{connection.label}</span>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === connection.id}
                    onClick={() => void verify(connection.id)}
                  >
                    Verificar agora
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busyId === connection.id}
                    onClick={() => void remove(connection.id)}
                  >
                    Remover
                  </Button>
                </div>
              </div>
              {result?.approved && <Badge variant="secondary">Grupo aprovado</Badge>}
              {result && !result.approved && (
                <Alert variant="warning">
                  <AlertDescription>
                    <ul className="list-disc ps-5">
                      {result.problems.map((problem) => (
                        <li key={problem.code}>{problem.message}</li>
                      ))}
                    </ul>
                  </AlertDescription>
                </Alert>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
