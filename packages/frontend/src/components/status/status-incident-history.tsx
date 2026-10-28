"use client";

import { useCallback, useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import api from "@/lib/api";

import { SEVERITY_LABEL, SEVERITY_VARIANT, type StatusIncident } from "./status-types";

export function StatusIncidentHistory(): React.JSX.Element {
  const [incidents, setIncidents] = useState<StatusIncident[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const response = await api.get<StatusIncident[]>("/status/incidents");
      setIncidents(response.data);
    } catch {
      // Sem histórico em caso de falha — a checagem em tempo real acima continua valendo.
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (isLoading || incidents.length === 0) {
    return <></>;
  }

  return (
    <Card className="mt-8">
      <CardHeader>
        <CardTitle className="text-base">Histórico de incidentes</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border">
          {incidents.map((incident) => (
            <li key={incident.id} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">{incident.title}</span>
                <div className="flex items-center gap-2">
                  <Badge variant={SEVERITY_VARIANT[incident.severity]}>
                    {SEVERITY_LABEL[incident.severity]}
                  </Badge>
                  <Badge variant={incident.resolvedAt ? "outline" : "secondary"}>
                    {incident.resolvedAt ? "Resolvido" : "Em aberto"}
                  </Badge>
                </div>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">{incident.message}</p>
              <p className="mt-1 text-xs text-muted-foreground">
                {new Date(incident.createdAt).toLocaleString("pt-BR")}
              </p>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
