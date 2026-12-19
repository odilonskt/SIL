"use client";

import { useEffect, useId, useRef, useState } from "react";

import { Cookie } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { getClarityProjectId } from "@/lib/clarity";
import { CONSENT_OPEN_EVENT, readConsent, saveConsent } from "@/lib/consent";

/**
 * Aviso de cookies não essenciais. Só aparece quando existe algo não essencial para ligar (hoje, o Clarity
 * configurado) e a pessoa ainda não decidiu; reabre pelo link "Privacidade e cookies". Aceitar e recusar têm o mesmo
 * peso visual: recusar não pode ser mais difícil que aceitar.
 */
export function CookieConsent() {
  const t = useTranslations("CookieConsent");
  const enabled = !!getClarityProjectId();
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const regionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    if (!readConsent()) {
      setOpen(true);
    }
    const reopen = () => {
      setOpen(true);
      // Aberto a pedido: leva o foco ao aviso para quem navega por teclado.
      requestAnimationFrame(() => regionRef.current?.focus());
    };
    window.addEventListener(CONSENT_OPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
  }, [enabled]);

  if (!enabled || !open) {
    return null;
  }

  const decide = (analytics: boolean) => {
    saveConsent(analytics);
    setOpen(false);
  };

  return (
    <section
      // Acima do dock do celular (abaixo de md), que ocupa o rodapé da tela.
      ref={regionRef}
      tabIndex={-1}
      aria-labelledby={titleId}
      className="fixed inset-x-3 bottom-24 z-50 mx-auto max-w-xl rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:inset-x-6 sm:p-5 md:bottom-6"
    >
      <div className="flex gap-3">
        <Cookie className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div className="space-y-3">
          <h2 id={titleId} className="text-sm font-semibold">
            {t("title")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t.rich("body", {
              link: (chunks) => (
                <Link
                  href="/privacy"
                  className="font-medium text-foreground underline underline-offset-4"
                >
                  {chunks}
                </Link>
              ),
            })}
          </p>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => decide(false)}>
              {t("reject")}
            </Button>
            <Button variant="outline" onClick={() => decide(true)}>
              {t("accept")}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
