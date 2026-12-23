"use client";

import { useCallback, useEffect, useState } from "react";

import { Bot } from "lucide-react";

import { useAuth } from "@/components/auth/auth-provider";
import { MyBotsPage } from "@/components/bots/my-bots-page";
import { ChannelLogo } from "@/components/brand/platform-logo";
import { BotsSkeleton } from "@/components/skeletons/page-skeletons";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SkeletonList, SkeletonRegion, SkeletonTable } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

type Platform =
  "TELEGRAM" | "DISCORD" | "WHATSAPP" | "WHATSAPP_ASSISTED" | "INSTAGRAM" | "SAAS_FEED" | "X";

type LogStatus = "DRAFT" | "SCHEDULED" | "ASSISTED" | "SENT" | "FAILED" | "CANCELED";

const PLATFORM_LABEL: Record<Platform, string> = {
  TELEGRAM: "Telegram",
  DISCORD: "Discord",
  WHATSAPP: "WhatsApp",
  WHATSAPP_ASSISTED: "WhatsApp (envio assistido)",
  INSTAGRAM: "Instagram",
  SAAS_FEED: "Feed do SaaS",
  X: "X (Twitter)",
};

const LOG_STATUS_LABEL: Record<LogStatus, string> = {
  DRAFT: "Rascunho",
  SCHEDULED: "Agendado",
  ASSISTED: "Aguardando envio manual",
  SENT: "Enviado",
  FAILED: "Falhou",
  CANCELED: "Cancelado",
};

const LOG_STATUS_VARIANT: Record<LogStatus, "default" | "destructive" | "outline" | "secondary"> = {
  DRAFT: "outline",
  SCHEDULED: "secondary",
  ASSISTED: "secondary",
  SENT: "default",
  FAILED: "destructive",
  CANCELED: "outline",
};

const MAX_ERROR_LENGTH = 200;

function truncateError(message: string): string {
  return message.length > MAX_ERROR_LENGTH ? `${message.slice(0, MAX_ERROR_LENGTH - 1)}…` : message;
}

interface AdminConnection {
  id: string;
  platform: Platform;
  label: string;
  isActive: boolean;
  createdAt: string;
  user: { id: string; name: string; email: string };
}

interface AdminLogEntry {
  id: string;
  status: LogStatus;
  sentAt: string | null;
  errorMessage: string | null;
  salesPost: { id: string; message: string; createdAt: string };
  connection: {
    id: string;
    platform: Platform;
    label: string;
    // O e-mail do dono só vem para ADMIN: a API o omite para os demais papéis.
    user: { id: string; name: string; email?: string };
  };
}

export function BotsAdminPage() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const [connections, setConnections] = useState<AdminConnection[]>([]);
  const [logs, setLogs] = useState<AdminLogEntry[]>([]);
  const [platformFilter, setPlatformFilter] = useState<Platform | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = useState<LogStatus | "ALL">("ALL");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const [connectionsRes, logsRes] = await Promise.all([
        api.get<AdminConnection[]>("/automation/connections/admin"),
        api.get<AdminLogEntry[]>("/automation/posts/admin/logs", {
          params: {
            platform: platformFilter === "ALL" ? undefined : platformFilter,
            status: statusFilter === "ALL" ? undefined : statusFilter,
          },
        }),
      ]);
      setConnections(connectionsRes.data);
      setLogs(logsRes.data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao carregar os bots"));
    } finally {
      setIsLoading(false);
    }
  }, [platformFilter, statusFilter]);

  useEffect(() => {
    if (user?.role === "ADMIN") {
      void load();
    }
  }, [user, load]);

  if (isAuthLoading) {
    return <BotsSkeleton />;
  }

  if (user?.role !== "ADMIN") {
    return <MyBotsPage />;
  }

  let connectionsBody: React.JSX.Element;
  if (isLoading) {
    connectionsBody = (
      <SkeletonRegion>
        <SkeletonTable rows={3} columns={5} />
      </SkeletonRegion>
    );
  } else if (connections.length === 0) {
    connectionsBody = error ? (
      <></>
    ) : (
      <EmptyState
        icon={Bot}
        as="h3"
        title="Nenhum bot cadastrado ainda."
        description="Os bots conectados pelos usuários aparecem aqui."
        className="border-0"
      />
    );
  } else {
    connectionsBody = (
      <div className="overflow-x-auto">
        <table role="table" className="table-stack w-full text-sm">
          <thead role="rowgroup">
            <tr role="row" className="border-b border-border text-start text-muted-foreground">
              {["Bot", "Plataforma", "Dono", "Status", "Criado em"].map((label) => (
                <th role="columnheader" key={label} className="py-2 pe-4 text-start font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody role="rowgroup" className="divide-y divide-border">
            {connections.map((c) => (
              <tr role="row" key={c.id}>
                <td role="cell" data-label="Bot" className="py-2 pe-4">
                  {c.label}
                </td>
                <td role="cell" data-label="Plataforma" className="py-2 pe-4">
                  <ChannelLogo
                    platform={c.platform}
                    label={PLATFORM_LABEL[c.platform]}
                    size={16}
                    withName
                    muted={!c.isActive}
                  />
                </td>
                <td role="cell" data-label="Dono" className="py-2 pe-4">
                  <span className="min-w-0 break-words">
                    {c.user.name} <span className="text-muted-foreground">({c.user.email})</span>
                  </span>
                </td>
                <td role="cell" data-label="Status" className="py-2 pe-4">
                  <Badge variant={c.isActive ? "default" : "outline"}>
                    {c.isActive ? "Ativo" : "Inativo"}
                  </Badge>
                </td>
                <td role="cell" data-label="Criado em" className="py-2 text-muted-foreground">
                  {new Date(c.createdAt).toLocaleDateString("pt-BR")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  let logsBody: React.JSX.Element;
  if (isLoading) {
    logsBody = <SkeletonList variant="divided" count={3} />;
  } else if (logs.length === 0) {
    logsBody = error ? (
      <></>
    ) : (
      <p className="text-sm text-muted-foreground">Nenhuma publicação nesse filtro.</p>
    );
  } else {
    logsBody = (
      <ul className="divide-y divide-border">
        {logs.map((log) => (
          <li key={log.id} className="py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2 font-medium">
                <ChannelLogo platform={log.connection.platform} size={16} decorative />
                <span className="truncate">
                  {PLATFORM_LABEL[log.connection.platform]} · {log.connection.label}
                </span>
              </span>
              <Badge variant={LOG_STATUS_VARIANT[log.status]}>{LOG_STATUS_LABEL[log.status]}</Badge>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {log.connection.user.name}
              {log.connection.user.email ? ` (${log.connection.user.email})` : ""} ·{" "}
              {log.sentAt
                ? new Date(log.sentAt).toLocaleString("pt-BR")
                : new Date(log.salesPost.createdAt).toLocaleString("pt-BR")}
            </p>
            <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
              {log.salesPost.message}
            </p>
            {log.errorMessage && (
              <p className="mt-1 text-sm text-destructive">
                Erro: {truncateError(log.errorMessage)}
              </p>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader description="Todas as conexões de canal (bots) cadastradas na plataforma e o log de publicações de cada uma, de todos os usuários" />

      {error && (
        <div className="mt-6">
          <LoadError message={error} onRetry={() => void load()} />
        </div>
      )}

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-lg">Bots cadastrados</CardTitle>
        </CardHeader>
        <CardContent>{connectionsBody}</CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-lg">Log de publicações</CardTitle>
            <div className="flex flex-wrap gap-2">
              <Select
                value={platformFilter}
                onValueChange={(v) => setPlatformFilter(v as Platform | "ALL")}
              >
                <SelectTrigger className="w-40" aria-label="Filtrar por plataforma">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todas as plataformas</SelectItem>
                  {(Object.keys(PLATFORM_LABEL) as Platform[]).map((p) => (
                    <SelectItem key={p} value={p}>
                      {PLATFORM_LABEL[p]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={statusFilter}
                onValueChange={(v) => setStatusFilter(v as LogStatus | "ALL")}
              >
                <SelectTrigger className="w-36" aria-label="Filtrar por status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos os status</SelectItem>
                  {(Object.keys(LOG_STATUS_LABEL) as LogStatus[]).map((s) => (
                    <SelectItem key={s} value={s}>
                      {LOG_STATUS_LABEL[s]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>{logsBody}</CardContent>
      </Card>
    </div>
  );
}
