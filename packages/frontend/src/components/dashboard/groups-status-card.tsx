"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { isAxiosError } from "axios";
import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton } from "@/components/ui/skeleton";
import { type ChannelList, listChannelLists } from "@/lib/api";

type LoadState = "loading" | "error" | "plan" | "ready";

/**
 * Grupos do painel: cada lista de canais com a quantidade de canais.
 * A contagem de pessoas por grupo de WhatsApp não aparece aqui: nenhuma integração atual a informa.
 */
export function GroupsStatusCard() {
  const [lists, setLists] = useState<ChannelList[]>([]);
  const [state, setState] = useState<LoadState>("loading");
  const run = useRef({ cancelled: false });

  const load = useCallback(async (ctl: { cancelled: boolean }) => {
    setState("loading");
    try {
      const data = await listChannelLists();
      if (!ctl.cancelled) {
        setLists(data);
        setState("ready");
      }
    } catch (e) {
      if (!ctl.cancelled) {
        setState(isAxiosError(e) && e.response?.status === 403 ? "plan" : "error");
      }
    }
  }, []);

  useEffect(() => {
    const ctl = { cancelled: false };
    run.current = ctl;
    void load(ctl);
    return () => {
      ctl.cancelled = true;
    };
  }, [load]);

  let body;
  if (state === "loading") {
    body = <Skeleton aria-hidden="true" className="h-24 w-full" />;
  } else if (state === "error") {
    body = (
      <LoadError
        message="Não foi possível carregar os grupos."
        onRetry={() => void load(run.current)}
      />
    );
  } else if (state === "plan") {
    body = (
      <p className="text-sm text-muted-foreground">
        Os grupos fazem parte de um plano pago.{" "}
        <Link href="/settings/billing" className="font-medium text-foreground underline">
          Ver planos
        </Link>
      </p>
    );
  } else if (lists.length === 0) {
    body = (
      <p className="text-sm text-muted-foreground">
        Nenhum grupo criado.{" "}
        <Link href="/compose" className="font-medium text-foreground underline">
          Criar um grupo de canais
        </Link>
      </p>
    );
  } else {
    body = (
      <ul className="divide-y divide-border" aria-label="Lista de grupos">
        {lists.map((list) => (
          <li key={list.id} className="flex items-center justify-between gap-4 py-3">
            <p className="min-w-0 truncate text-sm font-medium text-foreground">{list.name}</p>
            <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
              {list.items.length} {list.items.length === 1 ? "canal" : "canais"}
            </span>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Grupos</CardTitle>
        <p className="text-sm text-muted-foreground">Listas de canais para publicar</p>
      </CardHeader>
      <CardContent className="space-y-4">
        <LiveRegion>{state === "ready" ? `${lists.length} grupos carregados` : ""}</LiveRegion>
        {body}
        {state === "ready" && lists.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Pessoas por grupo de WhatsApp: não informado pela integração atual.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
