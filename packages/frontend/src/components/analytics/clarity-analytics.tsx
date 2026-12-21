"use client";

import { useEffect, useState } from "react";

import { usePathname } from "next/navigation";

import { getClarityProjectId, isClarityExcludedPath } from "@/lib/clarity";
import { CONSENT_CHANGED_EVENT, readConsent, type ConsentDecision } from "@/lib/consent";

type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[][] };

declare global {
  interface Window {
    clarity?: ClarityFn;
  }
}

const SCRIPT_ID = "ms-clarity";

function ensureQueue(): ClarityFn {
  // Fila oficial: chamadas feitas antes do script carregar são entregues quando ele chegar.
  window.clarity =
    window.clarity ??
    Object.assign(
      (...args: unknown[]) => {
        const fn = window.clarity!;
        fn.q = fn.q ?? [];
        fn.q.push(args);
      },
      { q: [] as unknown[][] }
    );
  return window.clarity;
}

function sendConsent(granted: boolean) {
  ensureQueue()("consentv2", {
    ad_Storage: "denied",
    analytics_Storage: granted ? "granted" : "denied",
  });
}

/**
 * Microsoft Clarity (mapa de calor e gravação de sessão) para medir a usabilidade. Só carrega com o ID configurado,
 * com o consentimento de análise e fora do admin e do staff. Anúncios nunca: ad_Storage vai sempre "denied".
 */
export function ClarityAnalytics() {
  const projectId = getClarityProjectId();
  const pathname = usePathname();
  const [consent, setConsent] = useState<ConsentDecision | null>(null);

  useEffect(() => {
    setConsent(readConsent());
    const onChange = (e: Event) => setConsent((e as CustomEvent<ConsentDecision>).detail);
    window.addEventListener(CONSENT_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, onChange);
  }, []);

  const allowed = !!projectId && consent?.analytics === true && !isClarityExcludedPath(pathname);

  useEffect(() => {
    if (!projectId) {
      return;
    }
    if (!allowed) {
      // Recusou depois de aceitar (ou entrou no admin): avisa o Clarity já carregado para parar de guardar cookies.
      if (document.getElementById(SCRIPT_ID)) {
        sendConsent(false);
      }
      return;
    }
    sendConsent(true);
    if (document.getElementById(SCRIPT_ID)) {
      return;
    }
    const script = document.createElement("script");
    script.id = SCRIPT_ID;
    script.async = true;
    script.src = `https://www.clarity.ms/tag/${encodeURIComponent(projectId)}`;
    document.head.appendChild(script);
  }, [projectId, allowed]);

  return null;
}
