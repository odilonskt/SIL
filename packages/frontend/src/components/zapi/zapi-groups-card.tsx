"use client";

import { useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getApiErrorMessage } from "@/lib/errors";

import { getGroupProblems, zapiApi } from "./zapi-api";
import type { GroupProblem, ZapiConnection, ZapiGroup, ZapiInstanceAuth } from "./zapi-types";

interface ZapiGroupsCardProps {
  auth: ZapiInstanceAuth | null;
  onConnected: (connection: ZapiConnection) => void;
}

/** Passo 3: escolher o grupo. O backend só aceita se o bot for admin e só admins puderem falar. */
export function ZapiGroupsCard({ auth, onConnected }: Readonly<ZapiGroupsCardProps>) {
  const [groups, setGroups] = useState<ZapiGroup[] | null>(null);
  const [selected, setSelected] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const [problems, setProblems] = useState<GroupProblem[]>([]);
  const [isBusy, setIsBusy] = useState(false);

  const loadGroups = async () => {
    if (!auth) {
      return;
    }
    setIsBusy(true);
    setError("");
    try {
      setGroups((await zapiApi.discoverGroups(auth)).groups);
    } catch (err) {
      setError(getApiErrorMessage(err, "Não foi possível listar os grupos"));
    } finally {
      setIsBusy(false);
    }
  };

  const connect = async () => {
    if (!auth) {
      return;
    }
    setIsBusy(true);
    setError("");
    setProblems([]);
    try {
      const connection = await zapiApi.connectGroup(auth, {
        label: label.trim(),
        groupId: selected,
      });
      setSelected("");
      setLabel("");
      onConnected(connection);
    } catch (err) {
      const found = getGroupProblems(err);
      setProblems(found);
      setError(getApiErrorMessage(err, "Não foi possível conectar o grupo"));
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">3. Escolher o grupo</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          O número conectado precisa ser <strong>administrador</strong> do grupo, e o grupo precisa
          estar configurado para que <strong>somente administradores enviem mensagens</strong>.
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={!auth || isBusy}
          onClick={() => void loadGroups()}
        >
          Buscar meus grupos
        </Button>

        {groups?.length === 0 && <p className="text-muted-foreground">Nenhum grupo encontrado.</p>}
        {groups && groups.length > 0 && (
          <fieldset className="space-y-2">
            <legend className="sr-only">Grupos</legend>
            {groups.map((group) => (
              <label key={group.phone} className="flex items-center gap-2">
                <input
                  type="radio"
                  name="zapi-group"
                  value={group.phone}
                  checked={selected === group.phone}
                  onChange={() => {
                    setSelected(group.phone);
                    setLabel((current) => current || group.name);
                  }}
                />
                {group.name || group.phone}
              </label>
            ))}
            <div className="max-w-sm space-y-1 pt-2">
              <Label htmlFor="zapi-label">Nome desta conexão</Label>
              <Input
                id="zapi-label"
                value={label}
                maxLength={100}
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
            <Button
              type="button"
              disabled={!selected || !label.trim() || isBusy}
              onClick={() => void connect()}
            >
              Conectar grupo
            </Button>
          </fieldset>
        )}

        {error && (
          <Alert variant="destructive">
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
      </CardContent>
    </Card>
  );
}
