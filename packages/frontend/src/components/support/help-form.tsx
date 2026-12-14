"use client";

import { useCallback, useEffect, useState } from "react";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useForm } from "react-hook-form";
import * as z from "zod";

import { useAuth } from "@/components/auth/auth-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton, SkeletonList } from "@/components/ui/skeleton";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import { AdminTicketsSection } from "./admin-tickets-section";

const ticketSchema = z.object({
  subject: z.string().min(1, "Assunto obrigatório").max(150, "Assunto muito longo"),
  message: z
    .string()
    .min(10, "Mensagem deve ter pelo menos 10 caracteres")
    .max(5000, "Mensagem muito longa"),
});

type TicketFormData = z.infer<typeof ticketSchema>;

type TicketStatus = "OPEN" | "IN_PROGRESS" | "CLOSED";

interface SupportTicket {
  id: string;
  subject: string;
  message: string;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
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

/** `wide`: ocupa a largura do contêiner (página de suporte do painel); sem ele, coluna centrada de 2xl. */
export function HelpForm({ wide = false }: Readonly<{ wide?: boolean }> = {}) {
  const width = wide ? "w-full" : "mx-auto max-w-2xl";
  const { user, isLoading: isAuthLoading } = useAuth();
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [isLoadingTickets, setIsLoadingTickets] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<TicketFormData>({
    resolver: zodResolver(ticketSchema),
    defaultValues: { subject: "", message: "" },
  });

  const loadTickets = useCallback(async () => {
    try {
      const response = await api.get<SupportTicket[]>("/support/tickets");
      setTickets(response.data);
    } catch {
      // Lista fica vazia; o formulário de criação continua funcionando normalmente.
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
      setError(getApiErrorMessage(err, "Erro ao enviar sua solicitação"));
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
          <Link
            href="/login"
            className="font-medium text-foreground underline underline-offset-4 hover:no-underline"
          >
            Faça login
          </Link>{" "}
          para abrir um chamado de suporte.
        </p>
      </div>
    );
  }

  return (
    <div id="chamado" className={`${width} scroll-mt-24`}>
      <h2 className="text-2xl font-semibold tracking-tight">Meus chamados</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Abra um chamado e acompanhe o status das suas solicitações
      </p>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-lg">Abrir novo chamado</CardTitle>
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
                Assunto
              </Label>
              <Input
                id="subject"
                placeholder="Resumo do seu problema"
                {...register("subject")}
                disabled={isSubmitting}
              />
              {errors.subject && (
                <p className="mt-1 text-sm text-destructive">{errors.subject.message}</p>
              )}
            </div>

            <div>
              <Label htmlFor="message" className="mb-2 block text-sm font-medium">
                Mensagem
              </Label>
              <textarea
                id="message"
                rows={4}
                placeholder="Descreva com detalhes o que está acontecendo"
                className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                {...register("message")}
                disabled={isSubmitting}
              />
              {errors.message && (
                <p className="mt-1 text-sm text-destructive">{errors.message.message}</p>
              )}
            </div>

            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Enviando..." : "Enviar chamado"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="text-lg">Seus chamados</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoadingTickets && <SkeletonList count={3} />}
          {!isLoadingTickets && tickets.length === 0 && (
            <p className="text-sm text-muted-foreground">Você ainda não abriu nenhum chamado.</p>
          )}
          {!isLoadingTickets && tickets.length > 0 && (
            <ul className="divide-y divide-border">
              {tickets.map((ticket) => (
                <li key={ticket.id} className="py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{ticket.subject}</span>
                    <Badge variant={STATUS_VARIANT[ticket.status]}>
                      {STATUS_LABEL[ticket.status]}
                    </Badge>
                  </div>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                    {ticket.message}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {new Date(ticket.createdAt).toLocaleString("pt-BR")}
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
