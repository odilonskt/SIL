"use client";

import { useState } from "react";

import { useTranslations } from "next-intl";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getApiErrorMessage } from "@/lib/errors";
import { useFocusOnError } from "@/lib/use-focus-on-error";

import { getGroupProblems, zapiApi } from "./zapi-api";
import type { GroupProblem, ZapiConnection } from "./zapi-types";

/** Mesmo formato que o backend aceita (GROUP_ID_PATTERN): confere antes de enviar. */
const GROUP_ID_PATTERN = /^[A-Za-z0-9@._-]{5,100}$/;

interface ZapiGroupsCardProps {
  paired: boolean;
  onConnected: (connection: ZapiConnection) => void;
}

/**
 * Passo 3: informar o grupo. O sistema não lista grupos nem confere se o número é admin, então o cliente
 * digita o identificador e CONFIRMA as duas condições; o sistema guarda a data da confirmação.
 */
export function ZapiGroupsCard({ paired, onConnected }: Readonly<ZapiGroupsCardProps>) {
  const [groupId, setGroupId] = useState("");
  const [label, setLabel] = useState("");
  const [botIsAdmin, setBotIsAdmin] = useState(false);
  const [adminOnlyMessages, setAdminOnlyMessages] = useState(false);
  const [error, setError] = useState("");
  const [problems, setProblems] = useState<GroupProblem[]>([]);
  const [isBusy, setIsBusy] = useState(false);
  const t = useTranslations("Zapi");
  const errorRef = useFocusOnError<HTMLDivElement>(error);

  // Primeiro motivo que impede o envio; vazio = pode conectar.
  let blockedReason = "";
  if (!paired) {
    blockedReason = t("groupNeedsPairing");
  } else if (groupId.trim() === "") {
    blockedReason = t("groupNeedsId");
  } else if (!GROUP_ID_PATTERN.test(groupId.trim())) {
    blockedReason = t("groupIdInvalid");
  } else if (label.trim() === "") {
    blockedReason = t("groupNeedsLabel");
  }
  const ready = blockedReason === "";

  const connect = async () => {
    if (!paired) {
      return;
    }
    setIsBusy(true);
    setError("");
    setProblems([]);
    try {
      const connection = await zapiApi.connectGroup({
        label: label.trim(),
        groupId: groupId.trim(),
        botIsAdmin,
        adminOnlyMessages,
      });
      setGroupId("");
      setLabel("");
      setBotIsAdmin(false);
      setAdminOnlyMessages(false);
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
        <CardTitle className="text-base">3. Informar o grupo</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Só divulgamos em grupo onde o número conectado é <strong>administrador</strong> e onde{" "}
          <strong>somente administradores enviam mensagens</strong>. O sistema ainda não consegue
          conferir isso, então a conferência é sua: confirme as duas condições abaixo.
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="zapi-group-id">Identificador do grupo</Label>
            <Input
              id="zapi-group-id"
              autoComplete="off"
              maxLength={100}
              disabled={!paired}
              value={groupId}
              onChange={(event) => setGroupId(event.target.value)}
            />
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
        <label className="flex items-start gap-2">
          <Checkbox
            checked={botIsAdmin}
            onCheckedChange={(value) => setBotIsAdmin(value === true)}
            aria-label="O número conectado é administrador do grupo"
          />
          <span>O número conectado é administrador deste grupo.</span>
        </label>
        <label className="flex items-start gap-2">
          <Checkbox
            checked={adminOnlyMessages}
            onCheckedChange={(value) => setAdminOnlyMessages(value === true)}
            aria-label="Somente administradores enviam mensagens no grupo"
          />
          <span>
            Este grupo está configurado para que somente administradores enviem mensagens.
          </span>
        </label>
        {blockedReason && (
          <p id="zapi-group-reason" className="text-muted-foreground">
            {blockedReason}
          </p>
        )}
        <Button
          type="button"
          disabled={!ready || isBusy}
          aria-describedby={ready ? undefined : "zapi-group-reason"}
          onClick={() => void connect()}
        >
          Conectar grupo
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
      </CardContent>
    </Card>
  );
}
