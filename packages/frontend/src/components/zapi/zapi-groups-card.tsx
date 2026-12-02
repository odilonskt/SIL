"use client";

import { useCallback, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getApiErrorMessage } from "@/lib/errors";
import { useFocusOnError } from "@/lib/use-focus-on-error";

import { getGroupProblems, zapiApi } from "./zapi-api";
import type { GroupProblem, ZapiConnection, ZapiGroup } from "./zapi-types";

interface ZapiGroupsCardProps {
  paired: boolean;
  onConnected: (connection: ZapiConnection) => void;
}

const isEligible = (group: ZapiGroup) => group.problems.length === 0;

/**
 * Passo 3: escolher o grupo. A lista vem do WhatsApp do número conectado e o backend confere se o número é admin e
 * se só admin fala: o cliente não declara nada. Grupo que não serve aparece desativado, com o motivo.
 */
export function ZapiGroupsCard({ paired, onConnected }: Readonly<ZapiGroupsCardProps>) {
  const [groups, setGroups] = useState<ZapiGroup[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [isLoadingGroups, setIsLoadingGroups] = useState(false);
  const [groupId, setGroupId] = useState("");
  const [label, setLabel] = useState("");
  const [error, setError] = useState("");
  const [problems, setProblems] = useState<GroupProblem[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const t = useTranslations("Zapi");
  const errorRef = useFocusOnError<HTMLDivElement>(error);

  const loadGroups = useCallback(async () => {
    setIsLoadingGroups(true);
    setError("");
    setProblems([]);
    try {
      const list = await zapiApi.listGroups();
      setGroups(list.groups);
      setTruncated(list.truncated);
      setGroupId((current) =>
        list.groups.some((group) => group.groupId === current && isEligible(group)) ? current : ""
      );
    } catch (err) {
      setError(getApiErrorMessage(err, "Não foi possível listar os grupos"));
    } finally {
      setIsLoadingGroups(false);
    }
  }, []);

  useEffect(() => {
    if (paired) {
      void loadGroups();
    }
  }, [paired, loadGroups]);

  const selected = groups.find((group) => group.groupId === groupId);

  // Primeiro motivo que impede o envio; vazio = pode conectar.
  let blockedReason = "";
  if (!paired) {
    blockedReason = t("groupNeedsPairing");
  } else if (!selected) {
    blockedReason = t("groupNeedsId");
  } else if (label.trim() === "") {
    blockedReason = t("groupNeedsLabel");
  }
  const ready = blockedReason === "";

  const connect = async () => {
    if (!paired || !selected) {
      return;
    }
    setIsBusy(true);
    setError("");
    setProblems([]);
    try {
      const connection = await zapiApi.connectGroup({
        label: label.trim(),
        groupId: selected.groupId,
      });
      setGroupId("");
      setLabel("");
      onConnected(connection);
    } catch (err) {
      setProblems(getGroupProblems(err));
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
          Só divulgamos em grupo onde o número conectado é <strong>administrador</strong> e onde{" "}
          <strong>somente administradores enviam mensagens</strong>. Conferimos isso no WhatsApp: os
          grupos que não atendem aparecem desativados, com o motivo.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="zapi-group-id">Grupo</Label>
            <select
              id="zapi-group-id"
              className="border-input bg-background text-foreground h-9 w-full rounded-md border px-3 text-sm disabled:opacity-50"
              disabled={!paired || isLoadingGroups}
              value={groupId}
              onChange={(event) => setGroupId(event.target.value)}
            >
              <option value="">{isLoadingGroups ? "Carregando grupos..." : "Selecione"}</option>
              {groups.map((group) => (
                <option key={group.groupId} value={group.groupId} disabled={!isEligible(group)}>
                  {group.subject}
                  {isEligible(group) ? "" : ` (${group.problems.map((p) => p.message).join("; ")})`}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="zapi-label">Nome desta conexão</Label>
            <Input
              id="zapi-label"
              disabled={!paired}
              maxLength={100}
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </div>
        </div>
        {paired && !isLoadingGroups && groups.length === 0 && !error && (
          <p className="text-muted-foreground">Este número não participa de nenhum grupo.</p>
        )}
        {truncated && (
          <p className="text-muted-foreground">
            Mostramos só os primeiros grupos. Se o seu não aparece, fale com o suporte.
          </p>
        )}
        {blockedReason && (
          <p id="zapi-group-reason" className="text-muted-foreground">
            {blockedReason}
          </p>
        )}
        <div className="flex gap-2">
          <Button
            type="button"
            disabled={!ready || isBusy}
            aria-describedby={ready ? undefined : "zapi-group-reason"}
            onClick={() => void connect()}
          >
            Conectar grupo
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={!paired || isLoadingGroups}
            onClick={() => void loadGroups()}
          >
            Atualizar lista
          </Button>
        </div>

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
      </CardContent>
    </Card>
  );
}
