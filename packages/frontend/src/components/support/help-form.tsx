"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import { LifeBuoy } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useForm } from "react-hook-form";
import * as z from "zod";

import { useAuth } from "@/components/auth/auth-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LoadError } from "@/components/ui/load-error";
import { Skeleton, SkeletonList } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { AdminTicketsSection } from "./admin-tickets-section";

const SUBJECT_MAX = 150;
const MESSAGE_MIN = 10;
const MESSAGE_MAX = 5000;

type HelpFormT = ReturnType<typeof useTranslations<"HelpForm">>;

// Mesmos limites do DTO do backend; as mensagens vêm do idioma da tela.
function buildTicketSchema(t: HelpFormT) {
  return z.object({
    subject: z.string().min(1, t("subjectRequired")).max(SUBJECT_MAX, t("subjectTooLong")),
    message: z
      .string()
      .min(MESSAGE_MIN, t("messageTooShort", { min: MESSAGE_MIN }))
      .max(MESSAGE_MAX, t("messageTooLong")),
  });
}

type TicketFormData = z.infer<ReturnType<typeof buildTicketSchema>>;

type TicketStatus = "OPEN" | "IN_PROGRESS" | "CLOSED";

interface SupportTicket {
  id: string;
  subject: string;
  message: string;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
}

const STATUS_VARIANT: Record<TicketStatus, "default" | "secondary" | "outline"> = {
  OPEN: "default",
  IN_PROGRESS: "secondary",
  CLOSED: "outline",
};

/** `wide`: ocupa a largura do contêiner (página de suporte do painel); sem ele, coluna centrada de 2xl. */
export function HelpForm({ wide = false }: Readonly<{ wide?: boolean }> = {}) {
  const width = wide ? "w-full" : "mx-auto max-w-2xl";
  const t = useTranslations("HelpForm");
  const locale = useLocale();
  const ticketSchema = useMemo(() => buildTicketSchema(t), [t]);
  const { user, isLoading: isAuthLoading } = useAuth();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [isLoadingTickets, setIsLoadingTickets] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [ticketsFailed, setTicketsFailed] = useState(false);
  const tState = useTranslations("ScreenStates");

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TicketFormData>({
    resolver: zodResolver(ticketSchema),
    defaultValues: {
      // Pedido do titular (LGPD art. 18): o prefixo deixa o chamado visível no atendimento (docs/LGPD.md).
      subject:
        typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("pedido") === "privacidade"
          ? t("privacySubject")
          : "",
      message: "",
    },
  });

  const loadTickets = useCallback(async () => {
    try {
      const response = await api.get<SupportTicket[]>("/support/tickets");
      setTickets(response.data);
      setTicketsFailed(false);
    } catch {
      // O formulário de criação continua funcionando normalmente.
      setTicketsFailed(true);
    } finally {
      setIsLoadingTickets(false);
    }
  }, []);

  useEffect(() => {
    if (user) {
      void loadTickets();
    }
  }, [user, loadTickets]);

  const onSubmit = async (data: TicketFormData) => {
    setIsSubmitting(true);
    setError("");

    try {
      await api.post("/support/tickets", data);
      reset();
      await loadTickets();
    } catch (err) {
      setError(getApiErrorMessage(err, t("sendError")));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isAuthLoading) {
    return (
      <div className={width}>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <div id="chamado" className={`${width} scroll-mt-24 py-16 text-center`}>
        <p className="text-muted-foreground">
          {t.rich("loginPrompt", {
            link: (chunks) => (
              <Link
                href="/login"
                className="font-medium text-foreground underline underline-offset-4 hover:no-underline"
              >
                {chunks}
              </Link>
            ),
          })}
        </p>
      </div>
    );
  }

  return (
    <div id="chamado" className={`${width} scroll-mt-24`}>
      <h2 className="text-2xl font-semibold tracking-tight">{t("title")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t("subtitle")}</p>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-lg">{t("newTicket")}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <form onSubmit={(e) => void handleSubmit(onSubmit)(e)} className="space-y-4" noValidate>
            <div>
              <Label htmlFor="subject" className="mb-2 block text-sm font-medium">
                {t("subject")}
              </Label>
              <Input
                id="subject"
                placeholder={t("subjectPlaceholder")}
                {...register("subject")}
                disabled={isSubmitting}
              />
              {errors.subject && (
                <p className="mt-1 text-sm text-destructive">{errors.subject.message}</p>
              )}
            </div>

            <div>
              <Label htmlFor="message" className="mb-2 block text-sm font-medium">
                {t("message")}
              </Label>
              <textarea
                id="message"
                rows={4}
                placeholder={t("messagePlaceholder")}
                className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                {...register("message")}
                disabled={isSubmitting}
              />
              {errors.message && (
                <p className="mt-1 text-sm text-destructive">{errors.message.message}</p>
              )}
            </div>

            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? t("submitting") : t("submit")}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-lg">{t("yourTickets")}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoadingTickets && <SkeletonList count={3} />}
          {!isLoadingTickets && ticketsFailed && (
            <LoadError
              message={tState("ticketsError")}
              retryLabel={tState("retry")}
              onRetry={() => void loadTickets()}
            />
          )}
          {!isLoadingTickets && !ticketsFailed && tickets.length === 0 && (
            <EmptyState
              icon={LifeBuoy}
              title={tState("ticketsTitle")}
              description={t("empty")}
              as="h3"
              className="border-0"
            />
          )}
          {!isLoadingTickets && tickets.length > 0 && (
            <ul className="divide-y divide-border">
              {tickets.map((ticket) => (
                <li key={ticket.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{ticket.subject}</span>
                    <Badge variant={STATUS_VARIANT[ticket.status]}>
                      {t(`status.${ticket.status}`)}
                    </Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {ticket.message}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Date(ticket.createdAt).toLocaleString(locale)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {user.role === "ADMIN" && <AdminTicketsSection />}
    </div>
  );
}
