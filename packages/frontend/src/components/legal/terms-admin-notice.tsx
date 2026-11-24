"use client";

import { useCallback, useEffect, useState } from "react";

import { useAuth } from "@/components/auth/auth-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import api from "@/lib/api";
import { getApiErrorMessage } from "@/lib/errors";

interface TermsVersion {
  version: number;
  updatedAt: string;
}

// Returning null when the viewer isn't an admin is the standard React early-return pattern.

export function TermsAdminNotice() {
  const { user } = useAuth();
  const [terms, setTerms] = useState<TermsVersion | null>(null);
  const [isNotifying, setIsNotifying] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadTerms = useCallback(async () => {
    try {
      const response = await api.get<TermsVersion>("/legal/terms");
      setTerms(response.data);
    } catch {
      // Seção só aparece pra admin; se falhar, simplesmente não mostra a versão.
    }
  }, []);

  useEffect(() => {
    if (user?.role === "ADMIN") {
      void loadTerms();
    }
  }, [user, loadTerms]);

  if (user?.role !== "ADMIN") {
    return null;
  }

  const handleNotify = async () => {
    setIsNotifying(true);
    setError("");
    setMessage("");
    try {
      const response = await api.post<{ version: number }>("/legal/terms/notify");
      setMessage(`Usuários notificados. Nova versão: ${response.data.version}.`);
      await loadTerms();
    } catch (err) {
      setError(getApiErrorMessage(err, "Erro ao notificar os usuários"));
    } finally {
      setIsNotifying(false);
      setIsConfirming(false);
    }
  };

  return (
    <div className="mt-4 rounded-lg border border-border bg-muted/40 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm">
          <p className="font-medium">Painel do admin</p>
          <p className="text-muted-foreground">
            {terms
              ? `Versão atual: ${terms.version} (atualizada em ${new Date(terms.updatedAt).toLocaleDateString("pt-BR")})`
              : "Carregando versão atual..."}
          </p>
        </div>
        <Button size="sm" onClick={() => setIsConfirming(true)} disabled={isNotifying}>
          {isNotifying ? "Enviando..." : "Notificar usuários sobre atualização"}
        </Button>
      </div>
      {error && (
        <Alert variant="destructive" className="mt-3">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {message && (
        <Alert className="mt-3">
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      )}
      <ConfirmDialog
        open={isConfirming}
        title="Notificar usuários"
        description="Isso envia um e-mail para todos os usuários avisando que os Termos mudaram. Confirmar?"
        confirmLabel="Confirmar"
        isPending={isNotifying}
        onConfirm={() => void handleNotify()}
        onCancel={() => setIsConfirming(false)}
      />
    </div>
  );
}
