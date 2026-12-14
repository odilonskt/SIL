import type { SalesPostStatus } from "@/components/automations/types";

export type HistoryFilter = "all" | "SENT" | "SCHEDULED" | "FAILED";

export const HISTORY_FILTERS: readonly { key: HistoryFilter; label: string }[] = [
  { key: "all", label: "Todas" },
  { key: "SENT", label: "Enviadas" },
  { key: "SCHEDULED", label: "Na fila" },
  { key: "FAILED", label: "Com falha" },
];

/** Texto e tom de cada situação: sempre com palavra, a cor sozinha não diz nada. */
export const STATUS_VIEW: Record<
  SalesPostStatus,
  { label: string; variant: "success" | "secondary" | "destructive" | "outline" }
> = {
  SENT: { label: "Enviada", variant: "success" },
  SCHEDULED: { label: "Na fila", variant: "secondary" },
  DRAFT: { label: "Rascunho", variant: "outline" },
  ASSISTED: { label: "Aguardando você", variant: "outline" },
  FAILED: { label: "Falhou", variant: "destructive" },
  CANCELED: { label: "Cancelada", variant: "outline" },
};

export const MESSAGE_MAX_LENGTH = 4096;
