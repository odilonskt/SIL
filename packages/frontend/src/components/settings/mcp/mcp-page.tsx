"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import type { SocialConnection } from "@/components/automations/types";
import { McpSkeleton } from "@/components/skeletons/page-skeletons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import api from "@/lib/api";

import type { ApiKey } from "../types";

import { IntegrationLogo } from "./integration-logo";
import { activeKeys, INTEGRATIONS, type Integration } from "./integrations";
import { McpPanel } from "./mcp-panel";

const FILTERS = ["all", "assistant", "channel", "connected"] as const;
type Filter = (typeof FILTERS)[number];

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

export function McpPage() {
  const t = useTranslations("Mcp");
  const { user, isLoading: isAuthLoading } = useAuth();
  // null = ainda não se sabe: nunca mostrar "Disponível" sem ter lido as chaves.
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [keysError, setKeysError] = useState(false);
  // Canais ("whatsapp", "telegram", "discord") com conexão ativa na conta.
  const [channels, setChannels] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [open, setOpen] = useState<Integration | null>(null);

  const opener = useRef<HTMLElement | null>(null);

  const loadKeys = useCallback(async () => {
    setKeysError(false);
    try {
      const { data } = await api.get<ApiKey[]>("/api-keys");
      setKeys(data);
    } catch {
      setKeysError(true);
    }
  }, []);

  const loadChannels = useCallback(async () => {
    try {
      const { data } = await api.get<SocialConnection[]>("/automation/connections");
      const active = data.filter((connection) => connection.isActive);
      setChannels(new Set(active.map(({ platform }) => platform.split("_")[0].toLowerCase())));
    } catch {
      // Sem a lista (plano sem automação, rede) o cartão segue como "Canal", sem afirmar o estado.
    }
  }, []);

  useEffect(() => {
    if (user) {
      void loadKeys();
      void loadChannels();
    }
  }, [user, loadKeys, loadChannels]);

  if (isAuthLoading) {
    return <McpSkeleton />;
  }

  if (!user) {
    return <SessionRequired message={t("signIn")} />;
  }

  const isConnected = (item: Integration) =>
    item.kind === "channel"
      ? channels.has(item.id)
      : Boolean(activeKeys(keys ?? [], item.keyName)[0]?.lastUsedAt);
  const nameOf = (item: Integration) => (item.id === "other" ? t("otherClient") : item.name);

  const visible = INTEGRATIONS.filter(
    (item) =>
      (filter === "all" || (filter === "connected" ? isConnected(item) : item.kind === filter)) &&
      plain(nameOf(item)).includes(plain(query))
  );

  const status = (item: Integration) => {
    if (item.kind === "channel" && !isConnected(item)) {
      return <Badge variant="outline">{t("channel")}</Badge>;
    }
    if (item.kind === "assistant" && keys === null) {
      return keysError ? <span /> : <Skeleton aria-hidden="true" className="h-5 w-20" />;
    }
    return isConnected(item) ? (
      <Badge variant="success" dot>
        {t("connected")}
      </Badge>
    ) : (
      <Badge variant="outline">{t("available")}</Badge>
    );
  };

  const reset = () => {
    setQuery("");
    setFilter("all");
  };

  return (
    <div className="space-y-6">
      <PageHeader description={t("description")} />

      {keysError && (
        <LoadError
          message={t("loadError")}
          retryLabel={t("retry")}
          onRetry={() => {
            void loadKeys();
          }}
        />
      )}

      <div className="flex flex-wrap items-center gap-4">
        <Input
          type="search"
          className="w-full sm:w-64"
          aria-label={t("search")}
          placeholder={t("search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div role="group" aria-label={t("filtersLabel")} className="flex flex-wrap gap-1">
          {FILTERS.map((value) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={filter === value ? "secondary" : "ghost"}
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {t(`filters.${value}`)}
            </Button>
          ))}
        </div>
      </div>
      <LiveRegion message={t("count", { count: visible.length })} />

      {visible.length === 0 ? (
        <div className="space-y-3 py-8 text-center">
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
          <Button type="button" variant="outline" onClick={reset}>
            {t("clear")}
          </Button>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visible.map((item) => {
            let action = t("connect");
            if (item.kind === "channel") {
              action = t("details");
            } else if (isConnected(item)) {
              action = t("manage");
            }
            return (
              <li key={item.id}>
                <Card className="relative h-full transition-colors hover:border-foreground/30">
                  <CardContent className="flex h-full flex-col gap-4 p-4">
                    <div className="flex items-center gap-3">
                      <IntegrationLogo integration={item} />
                      <h2 className="font-semibold">{nameOf(item)}</h2>
                    </div>
                    <div className="mt-auto flex items-center justify-between gap-2">
                      {status(item)}
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        aria-haspopup="dialog"
                        aria-label={`${action} ${nameOf(item)}`}
                        // o cartão inteiro abre o painel
                        className="after:absolute after:inset-0"
                        onClick={(event) => {
                          opener.current = event.currentTarget;
                          setOpen(item);
                        }}
                      >
                        {action}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </li>
            );
          })}
        </ul>
      )}

      <McpPanel
        integration={open && { ...open, name: nameOf(open) }}
        onClose={() => setOpen(null)}
        returnFocusTo={opener}
        onKeys={(data) => {
          setKeys(data);
          setKeysError(false);
        }}
      />
    </div>
  );
}
