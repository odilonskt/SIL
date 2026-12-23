"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { MoreHorizontal } from "lucide-react";
import { useTranslations } from "next-intl";

import type { PlanTier } from "@/components/settings/types";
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
  const t = useTranslations("BotTemplates.admin");
  const tState = useTranslations("ScreenStates");
  const tPlatform = useTranslations("Platforms");
  const tTier = useTranslations("PlanTiers");
  /** Nome do dono; o id só quando o backend não devolveu o `owner`. */
  const tierName = (value: string): string => (tTier.has(value) ? tTier(value) : value);
  const platformName = (value: string): string => (tPlatform.has(value) ? tPlatform(value) : value);
  const ownerLabel = (bot: AdminBotTemplate): string =>
    bot.owner?.name ?? t("clientFallback", { id: bot.ownerUserId ?? "" });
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
        setLoadError(getApiErrorMessage(err, t("loadError")));
      }
    }
  }, [kind, status, tier, t]);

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
      setActionError(getApiErrorMessage(err, t("updateError")));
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
      setActionError(getApiErrorMessage(err, t("deleteError")));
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
    content = (
      <LoadError message={loadError} onRetry={() => void load()} retryLabel={tState("retry")} />
    );
  } else if (bots === null) {
    content = (
      <div role="status" aria-label={t("loading")} className="space-y-2">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-12 w-full" />
      </div>
    );
  } else if (bots.length === 0) {
    content = hasFilter ? (
      <div className="space-y-3 py-8 text-center">
        <p className="text-sm text-muted-foreground">{t("emptyFiltered")}</p>
        <Button variant="outline" size="sm" onClick={clearFilters}>
          {t("clearFilters")}
        </Button>
      </div>
    ) : (
      <p className="py-8 text-center text-sm text-muted-foreground">{t("empty")}</p>
    );
  } else {
    content = (
      <ul className="divide-y divide-border">
        {bots.map((bot) => (
          <li key={bot.id} className="flex flex-wrap items-center justify-between gap-4 py-4">
            <div className="min-w-0 break-words">
              <p className="font-medium">{bot.name}</p>
              <p className="text-sm text-muted-foreground">
                {bot.ownerUserId ? t("custom", { owner: ownerLabel(bot) }) : t("generic")} ·{" "}
                {t("plan", { tier: tierName(bot.minTier) })}·{" "}
                {bot.platforms.map((p) => platformName(p)).join(", ")}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant={bot.isActive ? "default" : "secondary"}>
                {bot.isActive ? t("active") : t("inactive")}
              </Badge>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    aria-label={t("actionsOf", { name: bot.name })}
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
                    {t("edit")}
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void toggle(bot)}>
                    {bot.isActive ? t("deactivate") : t("activate")}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => {
                      setDeleting(bot);
                    }}
                  >
                    {t("delete")}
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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-semibold">{t("title")}</h2>
        <Button
          onClick={() => {
            openForm(null);
          }}
        >
          {t("newBot")}
        </Button>
      </div>
      {actionError && (
        <Alert variant="destructive">
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <FilterSelect
          label={t("filterKind")}
          value={kind}
          onChange={setKind}
          options={[
            [ALL, t("all")],
            ["generic", t("kindGeneric")],
            ["custom", t("kindCustom")],
          ]}
        />
        <FilterSelect
          label={t("filterStatus")}
          value={status}
          onChange={setStatus}
          options={[
            [ALL, t("all")],
            ["true", t("statusActive")],
            ["false", t("statusInactive")],
          ]}
        />
        <FilterSelect
          label={t("filterTier")}
          value={tier}
          onChange={setTier}
          options={[
            [ALL, t("all")],
            ...TIER_ORDER.map((tierKey): [string, string] => [tierKey, tTier(tierKey)]),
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
        title={deleting ? t("deleteTitle", { name: deleting.name }) : t("deleteTitleFallback")}
        description={t("deleteDescription")}
        confirmLabel={t("delete")}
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
