"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import type { ZapiConnection } from "./zapi-types";

interface ZapiConnectionsCardProps {
  connections: ZapiConnection[];
}

/** Grupos já conectados, um card por grupo. Cada um leva para a página própria, onde se confere e remove. */
export function ZapiConnectionsCard({ connections }: Readonly<ZapiConnectionsCardProps>) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Grupos conectados</CardTitle>
      </CardHeader>
      <CardContent className="text-sm">
        {connections.length === 0 ? (
          <p className="text-muted-foreground">Nenhum grupo conectado ainda.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {connections.map((connection) => (
              <li key={connection.id}>
                <Link
                  href={`/bots/whatsapp/${connection.id}`}
                  className="group flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border p-4 transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold"
                    >
                      {connection.label.trim().charAt(0).toLocaleUpperCase("pt-BR") || "#"}
                    </span>
                    <span className="min-w-0 space-y-1">
                      <span className="block truncate font-medium">{connection.label}</span>
                      <Badge variant={connection.isActive ? "success" : "outline"}>
                        {connection.isActive ? "Ativo: recebendo envios" : "Pausado"}
                      </Badge>
                    </span>
                  </span>
                  <ChevronRight
                    aria-hidden="true"
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
