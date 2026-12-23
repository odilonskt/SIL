"use client";

import { useCallback, useEffect, useState } from "react";

import { Bell } from "lucide-react";
import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { NotificationsSkeleton } from "@/components/skeletons/page-skeletons";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { LiveRegion } from "@/components/ui/live-region";
import { LoadError } from "@/components/ui/load-error";
import { PageHeader } from "@/components/ui/page-header";
import { SkeletonList } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { cn } from "@/lib/utils";

interface Notification {
  id: string;
  type: string;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
}

export function NotificationsList() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const tLive = useTranslations("Live");
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [markAllError, setMarkAllError] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await api.get<Notification[]>("/notifications");
      setNotifications(response.data);
      setLoadError(false);
    } catch {
      setLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void load();
    }
  }, [user, load]);

  const markAsRead = async (id: string): Promise<void> => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, readAt: new Date().toISOString() } : n))
    );
    try {
      await api.patch(`/notifications/${id}/read`);
    } catch {
      await load();
    }
  };

  const markAllAsRead = async (): Promise<void> => {
    setIsMarkingAll(true);
    setMarkAllError(false);
    try {
      await api.post("/notifications/read-all");
      await load();
    } catch {
      setMarkAllError(true);
    } finally {
      setIsMarkingAll(false);
    }
  };

  const unreadCount = notifications.filter((n) => !n.readAt).length;

  if (isAuthLoading) {
    return <NotificationsSkeleton />;
  }

  if (!user) {
    return <SessionRequired message="Você precisa estar logado para ver suas notificações." />;
  }

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        description="Avisos sobre a sua conta e suas solicitações"
        action={
          unreadCount > 0 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void markAllAsRead();
              }}
              disabled={isMarkingAll}
            >
              {isMarkingAll ? "Marcando..." : "Marcar todas como lidas"}
            </Button>
          ) : undefined
        }
      />

      {markAllError && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>Não foi possível marcar todas como lidas.</AlertDescription>
        </Alert>
      )}

      <LiveRegion>
        {isLoading ? tLive("loading") : tLive("results", { count: notifications.length })}
      </LiveRegion>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-lg">
            {loadError && "Suas notificações"}
            {!loadError && (unreadCount > 0 ? `${unreadCount} não lida(s)` : "Tudo em dia")}
          </CardTitle>
        </CardHeader>
        <CardContent aria-busy={isLoading}>{renderNotifications()}</CardContent>
      </Card>
    </div>
  );

  function renderNotifications(): React.JSX.Element {
    if (isLoading) {
      return <SkeletonList variant="divided" count={3} />;
    }
    if (loadError) {
      return (
        <LoadError
          message="Não foi possível carregar as notificações."
          onRetry={() => {
            setIsLoading(true);
            void load();
          }}
        />
      );
    }
    if (notifications.length === 0) {
      return (
        <EmptyState
          icon={Bell}
          as="h3"
          title="Nenhuma notificação ainda."
          description="Quando houver um aviso sobre a sua conta, ele aparece aqui."
          className="border-0"
        />
      );
    }
    return (
      <ul className="divide-y divide-border">
        {notifications.map((notification) => (
          <li
            key={notification.id}
            className={cn(
              "flex flex-wrap items-start justify-between gap-2 py-4",
              !notification.readAt && "font-medium"
            )}
          >
            <div className="min-w-0 break-words">
              <div className="flex items-center gap-2">
                <span>{notification.title}</span>
                {!notification.readAt && <Badge className="h-1.5 w-1.5 rounded-full p-0" />}
              </div>
              <p className="mt-0.5 text-sm font-normal text-muted-foreground">
                {notification.message}
              </p>
              <p className="mt-1 text-xs font-normal text-muted-foreground">
                {new Date(notification.createdAt).toLocaleString("pt-BR")}
              </p>
            </div>
            {!notification.readAt && (
              <Button
                variant="ghost"
                size="sm"
                className="shrink-0"
                onClick={() => {
                  void markAsRead(notification.id);
                }}
              >
                Marcar como lida
              </Button>
            )}
          </li>
        ))}
      </ul>
    );
  }
}
