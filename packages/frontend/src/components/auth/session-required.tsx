"use client";

import { useState } from "react";

import Link from "next/link";

import { useAuth } from "@/components/auth/auth-provider";
import { buttonVariants } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";

interface SessionRequiredProps {
  /** Texto da tela, por exemplo "Você precisa estar logado para ver os feedbacks." */
  readonly message: string;
  /** Caminho interno para onde o login devolve a pessoa (o login já valida com safeRedirect). */
  readonly next?: string;
}

export function SessionRequired({ message, next }: SessionRequiredProps) {
  const { sessionCheckFailed, refreshUser } = useAuth();
  const [isRetrying, setIsRetrying] = useState(false);

  if (sessionCheckFailed) {
    return (
      <div className="mx-auto max-w-2xl py-16">
        <LoadError
          message="Não foi possível verificar sua sessão. Tente novamente."
          isRetrying={isRetrying}
          onRetry={() => {
            setIsRetrying(true);
            void refreshUser().finally(() => setIsRetrying(false));
          }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl py-16 text-center">
      <p className="text-muted-foreground">{message}</p>
      <Link
        href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}
        className={buttonVariants({ className: "mt-4" })}
      >
        Entrar
      </Link>
    </div>
  );
}
