"use client";

import { useCallback, useEffect, useState } from "react";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useLatestRequest } from "@/hooks/use-latest-request";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

interface StaffUser {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
}

interface UsersListResponse {
  users: StaffUser[];
}

/**
 * Versão só-leitura de busca de usuário, pra SUPPORT achar a conta de quem
 * abriu um ticket — sem os controles de papel/ativação do UsersList
 * (aquele é ADMIN-only; aqui o backend (`GET /users`) já aceita SUPPORT,
 * mas a escrita em `/users/:id` continua ADMIN-only).
 */
export function StaffUserSearch() {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const startRequest = useLatestRequest();

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(timeout);
  }, [search]);

  const load = useCallback(async () => {
    // Aborta a busca anterior mesmo quando o campo foi limpo: sem isso uma resposta lenta repovoaria a lista vazia.
    const { signal } = startRequest();
    if (!debouncedSearch) {
      setUsers([]);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError("");
    try {
      const response = await api.get<UsersListResponse>("/users", {
        params: { page: 1, limit: 20, search: debouncedSearch },
        signal,
      });
      if (signal.aborted) {
        return;
      }
      setUsers(response.data.users);
    } catch (err) {
      if (signal.aborted) {
        return;
      }
      setError(getApiErrorMessage(err, "Erro ao buscar usuários"));
    } finally {
      if (!signal.aborted) {
        setIsLoading(false);
      }
    }
  }, [debouncedSearch, startRequest]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Buscar usuário</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <Input
          placeholder="Buscar por nome ou email..."
          aria-label="Buscar usuários"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="sm:max-w-sm"
        />

        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {isLoading && (
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-12 rounded-lg" />
            ))}
          </div>
        )}

        {!isLoading && debouncedSearch && users.length === 0 && (
          <p className="text-sm text-muted-foreground">Nenhum usuário encontrado.</p>
        )}

        {!isLoading && users.length > 0 && (
          <ul className="space-y-2">
            {users.map((target) => (
              <li
                key={target.id}
                className="flex items-center justify-between rounded-lg border border-border px-3 py-2"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium" title={target.name}>
                    {target.name}
                  </p>
                  <p className="truncate text-xs text-muted-foreground" title={target.email}>
                    {target.email}
                  </p>
                </div>
                {!target.isActive && <Badge variant="destructive">Inativo</Badge>}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
