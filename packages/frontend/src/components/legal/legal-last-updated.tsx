"use client";

import { useEffect, useState } from "react";

import api from "@/lib/api";

interface TermsVersion {
  updatedAt: string;
}

/**
 * "Última atualização" vinda da versão real dos Termos (`GET /legal/terms`, público). Se a API
 * falhar não mostra nada: melhor omitir a data do que escrever uma que ninguém garante.
 */
export function LegalLastUpdated() {
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get<TermsVersion>("/legal/terms")
      .then((response) => {
        const date = new Date(response.data.updatedAt);
        if (!cancelled && !Number.isNaN(date.getTime())) {
          setUpdatedAt(date);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!updatedAt) {
    return null;
  }

  return (
    <p className="mt-2 text-sm text-muted-foreground">
      Última atualização:{" "}
      <time dateTime={updatedAt.toISOString()}>
        {new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" }).format(updatedAt)}
      </time>
    </p>
  );
}
