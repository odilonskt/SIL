"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { MoreHorizontal } from "lucide-react";

import { PLATFORM_LABEL } from "@/components/automations/types";
import { PLAN_TIER_LABEL, type PlanTier } from "@/components/settings/types";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { LoadError } from "@/components/ui/load-error";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { getApiErrorMessage } from "@/lib/errors";

import { BotTemplateFormDialog } from "./bot-template-form-dialog";
import {
  adminBotTemplatesApi,
  type AdminBotTemplate,
  type AdminBotTemplateFilters,
} from "./bot-templates-api";

const ALL = "all";
const TIER_ORDER: PlanTier[] = ["FREE", "STARTER", "PRO", "BUSINESS", "ENTERPRISE"];

/** Sentinela "all" do Select vira filtro ausente; a query só leva o que foi escolhido. */
function toFilters(kind: string, status: string, tier: string): AdminBotTemplateFilters {
  return {
    kind: kind === ALL ? undefined : (kind as AdminBotTemplateFilters["kind"]),
    isActive: status === ALL ? undefined : (status as AdminBotTemplateFilters["isActive"]),
    minTier: tier === ALL ? undefined : tier,
  };
}

/** Nome do dono; o id só quando o backend não devolveu o `owner`. */
function ownerLabel(bot: AdminBotTemplate): string {
  return bot.owner?.name ?? `Cliente ${bot.ownerUserId ?? ""}`;
}

function FilterSelect({
  label,
  value,
  onChange,
  options,
}: Readonly<{
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: [string, string][];
}>) {
  const id = `bt-filter-${label}`;
  return (
    <div className="space-y-1">
      <Label htmlFor={id} className="text-sm">
        {label}
      </Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} aria-label={label} className="w-48">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map(([v, l]) => (
            <SelectItem key={v} value={v}>
              {l}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** Admin dos bots prontos. Os filtros vão ao backend (`GET /admin/bot-templates?...`), nunca no cliente. */
export function AdminBotTemplatesPage(): React.JSX.Element {
  const [bots, setBots] = useState<AdminBotTemplate[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<AdminBotTemplate | null>(null);
  const [deleting, setDeleting] = useState<AdminBotTemplate | null>(null);

  const [kind, setKind] = useState(ALL);
  const [status, setStatus] = useState(ALL);
  const [tier, setTier] = useState(ALL);
  const hasFilter = kind !== ALL || status !== ALL || tier !== ALL;
  // Cada carga ganha um número; resposta de carga anterior é descartada.
  const requestSeq = useRef(0);

  const load = useCallback(async () => {
    const seq = ++requestSeq.current;
    setLoadError("");
    setBots(null);
    try {
      const list = await adminBotTemplatesApi.list(toFilters(kind, status, tier));
      if (seq === requestSeq.current) {
        setBots(list);
      }
    } catch (err) {
      if (seq === requestSeq.current) {
        setLoadError(getApiErrorMessage(err, "Erro ao carregar os bots prontos"));
      }
    }
  }, [kind, status, tier]);

  useEffect(() => {
    void load();
  }, [load]);

  const clearFilters = () => {
    setKind(ALL);
    setStatus(ALL);
    setTier(ALL);
  };

  const replace = (saved: AdminBotTemplate) => {
    setBots((prev) =>
      prev?.some((b) => b.id === saved.id)
        ? prev.map((b) => (b.id === saved.id ? saved : b))
        : [saved, ...(prev ?? [])]
    );
  };

  const toggle = async (bot: AdminBotTemplate) => {
    setBusyId(bot.id);
    setActionError("");
    try {
      replace(await adminBotTemplatesApi.update(bot.id, { isActive: !bot.isActive }));
    } catch (err) {
      setActionError(getApiErrorMessage(err, "Erro ao atualizar o bot"));
    } finally {
      setBusyId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) {
      return;
    }
    setBusyId(deleting.id);
    setActionError("");
    try {
      await adminBotTemplatesApi.remove(deleting.id);
      setBots((prev) => prev?.filter((b) => b.id !== deleting.id) ?? null);
    } catch (err) {
      setActionError(getApiErrorMessage(err, "Erro ao excluir o bot"));
    } finally {
      setDeleting(null);
      setBusyId(null);
    }
  };

  const openForm = (bot: AdminBotTemplate | null) => {
    setEditing(bot);
    setFormOpen(true);
  };

  let content: React.JSX.Element;
  if (loadError) {
    content = <LoadError message={loadError} onRetry={() => void load()} />;
  } else if (bots === null) {
    content = (
      <div role="status" aria-label="Carregando" className="space-y-2">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  } else if (bots.length === 0) {
    content = hasFilter ? (
      <div className="space-y-3 py-8 text-center">
        <p className="text-sm text-muted-foreground">Nenhum bot com esses filtros</p>
        <Button variant="outline" size="sm" onClick={clearFilters}>
          Limpar filtros
        </Button>
      </div>
    ) : (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Nenhum bot pronto criado ainda. Use &quot;Novo bot&quot; para começar.
      </p>
    );
  } else {
    content = (
      <ul className="divide-y divide-border">
        {bots.map((bot) => (
          <li key={bot.id} className="flex items-center justify-between gap-4 py-3">
            <div className="min-w-0">
              <p className="font-medium">{bot.name}</p>
              <p className="text-sm text-muted-foreground">
                {bot.ownerUserId ? `Personalizado (${ownerLabel(bot)})` : "Genérico do SIL"} · Plano{" "}
                {PLAN_TIER_LABEL[bot.minTier as PlanTier] ?? bot.minTier} ·{" "}
                {bot.platforms.map((p) => PLATFORM_LABEL[p] ?? p).join(", ")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={bot.isActive ? "default" : "secondary"}>
                {bot.isActive ? "Ativo" : "Inativo"}
              </Badge>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={`Ações de ${bot.name}`}
                    disabled={busyId === bot.id}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => {
                      openForm(bot);
                    }}
                  >
                    Editar
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void toggle(bot)}>
                    {bot.isActive ? "Desativar" : "Ativar"}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => {
                      setDeleting(bot);
                    }}
                  >
                    Excluir
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Bots prontos</h1>
        <Button
          onClick={() => {
            openForm(null);
          }}
        >
          Novo bot
        </Button>
      </div>
      {actionError && (
        <Alert variant="destructive">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <FilterSelect
          label="Tipo"
          value={kind}
          onChange={setKind}
          options={[
            [ALL, "Todos"],
            ["generic", "Genéricos do SIL"],
            ["custom", "Personalizados"],
          ]}
        />
        <FilterSelect
          label="Status"
          value={status}
          onChange={setStatus}
          options={[
            [ALL, "Todos"],
            ["true", "Ativos"],
            ["false", "Inativos"],
          ]}
        />
        <FilterSelect
          label="Plano mínimo"
          value={tier}
          onChange={setTier}
          options={[
            [ALL, "Todos"],
            ...TIER_ORDER.map((t): [string, string] => [t, PLAN_TIER_LABEL[t]]),
          ]}
        />
      </div>
      <Card>
        <CardContent className="pt-6">{content}</CardContent>
      </Card>
      <BotTemplateFormDialog
        open={formOpen}
        editing={editing}
        onOpenChange={setFormOpen}
        onSaved={replace}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={`Excluir ${deleting?.name ?? "o bot"}?`}
        description="As campanhas já criadas com este bot continuam; ele some da galeria."
        confirmLabel="Excluir"
        destructive
        isPending={busyId !== null}
        onConfirm={() => void confirmDelete()}
        onCancel={() => {
          setDeleting(null);
        }}
      />
    </div>
  );
}
