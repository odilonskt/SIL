"use client";

import { useCallback, useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SkeletonList } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

type TicketStatus = "OPEN" | "IN_PROGRESS" | "CLOSED";

interface AdminTicket {
  id: string;
  subject: string;
  message: string;
  status: TicketStatus;
  adminReply: string | null;
  respondedAt: string | null;
  createdAt: string;
  updatedAt: string;
  user: { id: string; name: string; email: string };
}

const STATUS_LABEL: Record<TicketStatus, string> = {
  OPEN: "Aberto",
  IN_PROGRESS: "Em andamento",
  CLOSED: "Fechado",
};

const STATUS_VARIANT: Record<TicketStatus, "default" | "secondary" | "outline"> = {
  OPEN: "default",
  IN_PROGRESS: "secondary",
  CLOSED: "outline",
};

const STATUS_OPTIONS: TicketStatus[] = ["OPEN", "IN_PROGRESS", "CLOSED"];

export function AdminTicketsSection() {
  const [tickets, setTickets] = useState<AdminTicket[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<TicketStatus | "ALL">("OPEN");
  const [error, setError] = useState("");
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const loadTickets = useCallback(async (status: TicketStatus | "ALL") => {
    setIsLoading(true);
    setError("");
    try {
      const response = await api.get<AdminTicket[]>("/support/tickets/admin", {
        params: status === "ALL" ? undefined : { status },
      });
      setTickets(response.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar os chamados"));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTickets(statusFilter);
  }, [statusFilter, loadTickets]);

  const handleRespond = async (ticketId: string, status: TicketStatus) => {
    setSavingId(ticketId);
    setError("");
    try {
      await api.patch(`/support/tickets/admin/${ticketId}`, {
        status,
        reply: replyDrafts[ticketId]?.trim() || undefined,
      });
      setReplyDrafts((prev) => ({ ...prev, [ticketId]: "" }));
      await loadTickets(statusFilter);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao responder o chamado"));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <Card className="mt-6 border-dashed">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <CardTitle className="text-lg">Painel do admin — todos os chamados</CardTitle>
          <Select
            value={statusFilter}
            onValueChange={(v) => setStatusFilter(v as TicketStatus | "ALL")}
          >
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Todos os status</SelectItem>
              {STATUS_OPTIONS.map((s) => (
                <SelectItem key={s} value={s}>
                  {STATUS_LABEL[s]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {isLoading && <SkeletonList count={3} />}
        {!isLoading && tickets.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhum chamado nesse filtro.</p>
        )}
        {!isLoading && tickets.length > 0 && (
          <ul className="space-y-4">
            {tickets.map((ticket) => (
              <li key={ticket.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{ticket.subject}</span>
                  <Badge variant={STATUS_VARIANT[ticket.status]}>
                    {STATUS_LABEL[ticket.status]}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {ticket.user.name} · {ticket.user.email} ·{" "}
                  {new Date(ticket.createdAt).toLocaleString("pt-BR")}
                </p>
                <p className="mt-2 text-sm">{ticket.message}</p>

                {ticket.adminReply && (
                  <div className="mt-2 rounded-md bg-muted px-3 py-2 text-sm">
                    <span className="font-medium">Resposta enviada: </span>
                    {ticket.adminReply}
                  </div>
                )}

                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <textarea
                    rows={2}
                    placeholder="Responder (opcional)"
                    className="flex-1 rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                    value={replyDrafts[ticket.id] ?? ""}
                    onChange={(e) =>
                      setReplyDrafts((prev) => ({ ...prev, [ticket.id]: e.target.value }))
                    }
                    disabled={savingId === ticket.id}
                  />
                  <div className="flex gap-2">
                    {STATUS_OPTIONS.filter((s) => s !== ticket.status).map((s) => (
                      <Button
                        key={s}
                        size="sm"
                        variant="outline"
                        disabled={savingId === ticket.id}
                        onClick={() => {
                          void handleRespond(ticket.id, s);
                        }}
                      >
                        {savingId === ticket.id ? "..." : STATUS_LABEL[s]}
                      </Button>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
