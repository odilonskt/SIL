"use client";

import { useCallback, useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/errors";
import { useFocusOnError } from "@/lib/use-focus-on-error";

import { getGroupProblems, zapiApi } from "./zapi-api";
import type { GroupProblem, ZapiConnection, ZapiGroupItem } from "./zapi-types";

interface ZapiGroupsCardProps {
  paired: boolean;
  onConnected: (connection: ZapiConnection) => void;
}

/** O backend limita o nome da conexão a 100 caracteres. */
const labelOf = (group: ZapiGroupItem) => group.name.trim().slice(0, 100);

/** Papel do número no grupo, lido no WhatsApp. Sempre com texto: a cor sozinha não diz nada. */
function Check({ ok, children }: Readonly<{ ok: boolean; children: string }>) {
  return <Badge variant={ok ? "success" : "outline"}>{`${children}: ${ok ? "sim" : "não"}`}</Badge>;
}

/**
 * Passo 3: escolher o grupo. O sistema lista os grupos que o número conectado enxerga e mostra, para cada um,
 * se o número é administrador e se só administradores enviam. Só o grupo que atende às duas condições conecta.
 */
export function ZapiGroupsCard({ paired, onConnected }: Readonly<ZapiGroupsCardProps>) {
  const [groups, setGroups] = useState<ZapiGroupItem[] | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [connectingId, setConnectingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [problems, setProblems] = useState<GroupProblem[]>([]);
  const errorRef = useFocusOnError<HTMLDivElement>(error);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError("");
    setProblems([]);
    try {
      setGroups(await zapiApi.listGroups());
    } catch (err) {
      setError(getApiErrorMessage(err, "Não foi possível listar os grupos. Tente novamente"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Ao parear nesta sessão, já mostra os grupos; sem parear, o botão tenta com a sessão que já existe.
  useEffect(() => {
    if (paired) {
      void load();
    }
  }, [paired, load]);

  const connect = async (group: ZapiGroupItem) => {
    setConnectingId(group.id);
    setError("");
    setProblems([]);
    try {
      const connection = await zapiApi.connectGroup({ label: labelOf(group), groupId: group.id });
      setGroups((current) =>
        current?.map((item) => (item.id === group.id ? { ...item, alreadyConnected: true } : item)) ??
        current,
      );
      onConnected(connection);
    } catch (err) {
      setProblems(getGroupProblems(err));
      setError(getApiErrorMessage(err, "Não foi possível conectar o grupo"));
    } finally {
      setConnectingId(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">3. Escolher o grupo</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Só divulgamos em grupo onde o número conectado é <strong>administrador</strong> e onde{" "}
          <strong>somente administradores enviam mensagens</strong>. Conferimos isso direto no
          WhatsApp: abaixo estão os grupos que o número enxerga.
        </p>

        <Button
          type="button"
          variant="outline"
          disabled={isLoading}
          onClick={() => void load()}
        >
          {paired || groups ? "Atualizar lista" : "Já conectei o número: ver meus grupos"}
        </Button>

        {error && (
          <Alert ref={errorRef} tabIndex={-1} variant="destructive">
            <AlertDescription>
              {error}
              {problems.length > 0 && (
                <ul className="mt-1 list-disc ps-5">
                  {problems.map((problem) => (
                    <li key={problem.code}>{problem.message}</li>
                  ))}
                </ul>
              )}
            </AlertDescription>
          </Alert>
        )}

        {isLoading && !groups && (
          <div className="space-y-3" aria-busy="true" aria-label="Carregando grupos">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-20 w-full" />
          </div>
        )}

        {groups?.length === 0 && (
          <p className="text-muted-foreground">
            O número ainda não está em nenhum grupo. Adicione-o a um grupo, torne-o administrador e
            toque em &quot;Atualizar lista&quot;.
          </p>
        )}

        {groups && groups.length > 0 && (
          <ul className="space-y-3" aria-busy={isLoading}>
            {groups.map((group) => (
              <li key={group.id} className="space-y-2 rounded-md border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{group.name}</p>
                    <p className="text-xs text-muted-foreground">{group.size} participantes</p>
                  </div>
                  {group.alreadyConnected ? (
                    <Badge variant="outline">Já conectado</Badge>
                  ) : (
                    <Button
                      type="button"
                      disabled={!group.eligible || connectingId !== null}
                      aria-describedby={group.eligible ? undefined : `grupo-${group.id}-motivo`}
                      onClick={() => void connect(group)}
                    >
                      {connectingId === group.id ? "Conectando..." : "Conectar"}
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Check ok={group.botIsAdmin}>Número é administrador</Check>
                  <Check ok={group.adminOnlyMessages}>Só administradores enviam</Check>
                </div>
                {!group.eligible && !group.alreadyConnected && (
                  <ul
                    id={`grupo-${group.id}-motivo`}
                    className="list-disc ps-5 text-muted-foreground"
                  >
                    {group.problems.map((problem) => (
                      <li key={problem.code}>{problem.message}</li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
