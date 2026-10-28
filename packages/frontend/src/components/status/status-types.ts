export type IncidentSeverity = "INFO" | "MINOR" | "MAJOR";

export interface StatusIncident {
  id: string;
  title: string;
  message: string;
  severity: IncidentSeverity;
  resolvedAt: string | null;
  createdAt: string;
}

export const SEVERITY_LABEL: Record<IncidentSeverity, string> = {
  INFO: "Informativo",
  MINOR: "Instabilidade menor",
  MAJOR: "Incidente grave",
};

export const SEVERITY_VARIANT: Record<IncidentSeverity, "default" | "secondary" | "destructive"> = {
  INFO: "secondary",
  MINOR: "default",
  MAJOR: "destructive",
};

export type ServiceStatus = "up" | "down";

export interface HealthReport {
  status: "ok" | "degraded";
  timestamp: string;
  services: {
    api: ServiceStatus;
    database: ServiceStatus;
    redis: ServiceStatus;
  };
}

export const POLL_INTERVAL_MS = 30_000;
