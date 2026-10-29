"use client";

import { useCallback, useEffect, useState } from "react";

import { formatDistanceToNowStrict } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  CreditCard,
  KeyRound,
  Link2,
  Loader2,
  MessageCircle,
  Send,
  type LucideIcon,
} from "lucide-react";

import { BlurFade } from "@/components/magicui/blur-fade";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LoadError } from "@/components/ui/load-error";
import api from "@/lib/api";
import { cn } from "@/lib/utils";

interface ActivityItem {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  createdAt: string;
}

interface ActivityPage {
  items: ActivityItem[];
  meta: { total: number; page: number; limit: number; totalPages: number };
}

const PAGE_SIZE = 10;

const ACTION_META: Record<string, { label: string; icon: LucideIcon }> = {
  AFFILIATE_LINK_GENERATED: { label: "Link de afiliado gerado", icon: Link2 },
  AUTOMATION_STARTED: { label: "Post publicado", icon: Send },
  AUTOMATION_FAILED: { label: "Falha ao publicar", icon: Send },
  API_KEY_CREATED: { label: "Chave de API criada", icon: KeyRound },
  API_KEY_REVOKED: { label: "Chave de API revogada", icon: KeyRound },
  PAYMENT_CONFIRMED: { label: "Pagamento confirmado", icon: CreditCard },
  TELEGRAM_LINKED: { label: "Telegram conectado", icon: Send },
  TELEGRAM_UNLINKED: { label: "Telegram desconectado", icon: Send },
  SUPPORT_TICKET_CREATED: { label: "Chamado aberto", icon: MessageCircle },
  SUPPORT_TICKET_UPDATED: { label: "Chamado atualizado", icon: MessageCircle },
};

export function ActivityFeed({ className }: { className?: string }) {
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState(false);

  const loadFirstPage = useCallback(() => {
    setLoadError(false);
    api
      .get<ActivityPage>("/activity/me", { params: { page: 1, limit: PAGE_SIZE } })
      .then((res) => {
        setItems(res.data.items);
        setPage(res.data.meta.page);
        setTotalPages(res.data.meta.totalPages);
      })
      .catch(() => setLoadError(true));
  }, []);

  useEffect(() => {
    loadFirstPage();
  }, [loadFirstPage]);

  const loadMore = useCallback(async () => {
    setIsLoadingMore(true);
    setLoadMoreError(false);
    try {
      const nextPage = page + 1;
      const res = await api.get<ActivityPage>("/activity/me", {
        params: { page: nextPage, limit: PAGE_SIZE },
      });
      setItems((prev) => [...(prev ?? []), ...res.data.items]);
      setPage(res.data.meta.page);
      setTotalPages(res.data.meta.totalPages);
    } catch {
      // A lista atual continua exibida; o aviso abaixo permite nova tentativa.
      setLoadMoreError(true);
    } finally {
      setIsLoadingMore(false);
    }
  }, [page]);

  return (
    <Card className={cn("rounded-3xl", className)}>
      <CardHeader>
        <CardTitle className="text-lg">Atividade recente</CardTitle>
      </CardHeader>
      <CardContent>
        {renderItems()}

        {loadMoreError && (
          <Alert variant="destructive" className="mt-4">
            <AlertDescription>Não foi possível carregar mais atividades.</AlertDescription>
          </Alert>
        )}

        {items && items.length > 0 && page < totalPages && (
          <Button
            variant="outline"
            size="sm"
            className="mt-4 w-full"
            onClick={() => {
              void loadMore();
            }}
            disabled={isLoadingMore}
          >
            {isLoadingMore ? (
              <>
                <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                Carregando...
              </>
            ) : (
              "Carregar mais"
            )}
          </Button>
        )}
      </CardContent>
    </Card>
  );

  function renderItems(): React.JSX.Element {
    if (loadError) {
      return (
        <LoadError message="Não foi possível carregar sua atividade." onRetry={loadFirstPage} />
      );
    }
    if (items === null) {
      return (
        <div className="space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-10 animate-pulse rounded-md bg-muted" />
          ))}
        </div>
      );
    }
    if (items.length === 0) {
      return (
        <p className="text-sm text-muted-foreground">
          Sua atividade vai aparecer aqui assim que você gerar links, publicar posts ou criar
          campanhas.
        </p>
      );
    }
    return (
      <ul className="space-y-1">
        {items.map((item, index) => {
          const meta = ACTION_META[item.action] ?? {
            label: item.action,
            icon: Link2,
          };
          const Icon = meta.icon;
          return (
            <BlurFade key={item.id} delay={index * 0.03} inView>
              <li className="flex items-center gap-3 rounded-lg px-2 py-2.5 transition-colors hover:bg-accent">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted">
                  <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm">{meta.label}</span>
                <time dateTime={item.createdAt} className="shrink-0 text-xs text-muted-foreground">
                  {formatDistanceToNowStrict(new Date(item.createdAt), {
                    locale: ptBR,
                    addSuffix: true,
                  })}
                </time>
              </li>
            </BlurFade>
          );
        })}
      </ul>
    );
  }
}
