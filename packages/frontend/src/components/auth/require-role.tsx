"use client";

import { Skeleton } from "@/components/ui/skeleton";

import { useAuth } from "./auth-provider";

interface RequireRoleProps {
  roles: string[];
  children: React.ReactNode;
}

/**
 * Gate de UX, não de segurança: só esconde conteúdo administrativo de quem
 * não tem o papel certo. A aplicação de verdade é sempre no backend
 * (`@Roles(...)` + `RolesGuard`, que relê o papel do banco a cada request)
 * — um usuário que chegasse aqui sem o papel ainda levaria 403 de qualquer
 * endpoint que chamasse.
 */
export function RequireRole({ roles, children }: RequireRoleProps) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <Skeleton className="h-64 rounded-lg" />;
  }

  if (!user) {
    return (
      <div className="py-16 text-center">
        <p className="text-muted-foreground">Você precisa estar logado para ver esta página.</p>
      </div>
    );
  }

  if (!roles.includes(user.role)) {
    return (
      <div className="py-16 text-center">
        <p className="text-muted-foreground">Você não tem permissão para acessar esta página.</p>
      </div>
    );
  }

  return <>{children}</>;
}
