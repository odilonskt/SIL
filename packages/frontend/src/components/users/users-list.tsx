"use client";

import { useCallback, useEffect, useState } from "react";

import { useTranslations } from "next-intl";

import { useAuth } from "@/components/auth/auth-provider";
import { SessionRequired } from "@/components/auth/session-required";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { LiveRegion } from "@/components/ui/live-region";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useLatestRequest } from "@/hooks/use-latest-request";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

import type { AppUser, UserRole, UsersListResponse } from "./types";

const PAGE_SIZE = 20;

type PendingAction = { target: AppUser; role: UserRole } | { target: AppUser; role?: undefined };

function describeAction(action: PendingAction): { title: string; description: string } {
  const { target, role } = action;
  if (role === undefined) {
    return {
      title: `Desativar ${target.name}?`,
      description: `${target.name} (${target.email}) perderá o acesso à plataforma até ser ativado de novo.`,
    };
  }
  const warning =
    role === "ADMIN"
      ? " Esse usuário passará a ter acesso total à administração da plataforma."
      : "";
  return {
    title: `Trocar o papel de ${target.name}?`,
    description: `${target.name} passará de ${target.role} para ${role}.${warning}`,
  };
}

export function UsersList() {
  const { user, isLoading: isAuthLoading } = useAuth();
  const tLive = useTranslations("Live");

  const [users, setUsers] = useState<AppUser[]>([]);
  const [meta, setMeta] = useState<UsersListResponse["meta"] | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);
  const startUsersRequest = useLatestRequest();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<PendingAction | null>(null);

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 400);
    return () => clearTimeout(timeout);
  }, [search]);

  const loadUsers = useCallback(async () => {
    // Só a requisição mais recente vale: a anterior é abortada e uma resposta velha nunca sobrescreve a nova.
    const { signal } = startUsersRequest();
    setIsLoading(true);
    setError("");
    try {
      const response = await api.get<UsersListResponse>("/users", {
        params: { page, limit: PAGE_SIZE, search: debouncedSearch || undefined },
        signal,
      });
      if (signal.aborted) {
        return;
      }
      setUsers(response.data.users);
      setMeta(response.data.meta);
    } catch (err) {
      if (signal.aborted) {
        return;
      }
      setError(getApiErrorMessage(err, "Erro ao carregar usuários"));
    } finally {
      if (!signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [page, debouncedSearch, startUsersRequest]);

  useEffect(() => {
    if (user?.role === "ADMIN") {
      void loadUsers();
    }
  }, [user, loadUsers]);

  const updateUser = async (target: AppUser, data: { isActive?: boolean; role?: UserRole }) => {
    setPendingId(target.id);
    setError("");
    try {
      await api.patch(`/users/${target.id}`, data);
      await loadUsers();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao atualizar o usuário"));
    } finally {
      setPendingId(null);
    }
  };

  const confirmAction = async (): Promise<void> => {
    if (!confirming) {
      return;
    }
    const { target, role } = confirming;
    await updateUser(target, role === undefined ? { isActive: false } : { role });
    setConfirming(null);
  };

  if (isAuthLoading) {
    return <div className="h-64 animate-pulse rounded-lg bg-muted" />;
  }

  if (!user) {
    return <SessionRequired message="Você precisa estar logado para ver esta página." />;
  }

  if (user.role !== "ADMIN") {
    return (
      <div className="py-16 text-center">
        <p className="text-muted-foreground">Acesso restrito a administradores.</p>
      </div>
    );
  }

  return (
    <div>
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Usuários</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Gerencie contas, papéis e acesso à plataforma
        </p>
      </div>

      <Input
        placeholder="Buscar por nome ou email..."
        aria-label="Buscar usuários"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="mt-6 sm:max-w-sm"
      />

      {error && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <LiveRegion>
        {isLoading ? tLive("loading") : tLive("results", { count: meta?.total ?? users.length })}
      </LiveRegion>

      <div className="mt-6">
        {isLoading && users.length === 0 && (
          <div className="space-y-3">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="h-16 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        )}
        {!isLoading && users.length === 0 && (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Nenhum usuário encontrado.
          </p>
        )}
        {users.length > 0 && (
          <ul className="space-y-3">
            {users.map((target) => {
              const isSelf = target.id === user.id;
              const isPending = pendingId === target.id;
              return (
                <li key={target.id}>
                  <Card>
                    <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium">{target.name}</span>
                          {!target.isActive && <Badge variant="destructive">Inativo</Badge>}
                          {isSelf && <Badge variant="outline">Você</Badge>}
                        </div>
                        <p className="mt-1 text-sm text-muted-foreground">{target.email}</p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Select
                          value={target.role}
                          onValueChange={(v) => {
                            setConfirming({ target, role: v as UserRole });
                          }}
                          disabled={isSelf || isPending}
                        >
                          <SelectTrigger className="w-36" aria-label={`Papel de ${target.name}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="USER">USER</SelectItem>
                            <SelectItem value="SUPPORT">SUPPORT</SelectItem>
                            <SelectItem value="ANALYST">ANALYST</SelectItem>
                            <SelectItem value="ADMIN">ADMIN</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={isSelf || isPending}
                          onClick={() => {
                            if (target.isActive) {
                              setConfirming({ target });
                            } else {
                              void updateUser(target, { isActive: true });
                            }
                          }}
                        >
                          {target.isActive ? "Desativar" : "Ativar"}
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        open={confirming !== null}
        {...(confirming ? describeAction(confirming) : { title: "", description: "" })}
        confirmLabel="Confirmar"
        destructive={confirming?.role === undefined}
        isPending={pendingId !== null}
        onConfirm={() => {
          void confirmAction();
        }}
        onCancel={() => setConfirming(null)}
      />

      {meta && meta.totalPages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Anterior
          </Button>
          <span className="text-sm text-muted-foreground">
            Página {meta.page} de {meta.totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= meta.totalPages}
            onClick={() => setPage((p) => Math.min(meta.totalPages, p + 1))}
          >
            Próxima
          </Button>
        </div>
      )}
    </div>
  );
}
