"use client";

import { useEffect, useId, useRef, useState } from "react";

import { Cookie } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import { getClarityProjectId } from "@/lib/clarity";
import { CONSENT_OPEN_EVENT, readConsent, saveConsent } from "@/lib/consent";
import { hasAds } from "@/lib/pixels";

/**
 * Aviso de cookies não essenciais. Só aparece quando existe algo não essencial para ligar (Clarity ou pixel de
 * anúncio configurado) e a pessoa ainda não decidiu; reabre pelo link "Privacidade e cookies". Com os dois, cada
 * finalidade é marcada à parte. Aceitar e recusar têm o mesmo peso visual: recusar não pode ser mais difícil.
 */
export function CookieConsent() {
  const t = useTranslations("CookieConsent");
  const clarity = !!getClarityProjectId();
  const ads = hasAds();
  const enabled = clarity || ads;
  const both = clarity && ads;
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState({ analytics: false, ads: false });
  const titleId = useId();
  const regionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const show = () => {
      const current = readConsent();
      setChoice({ analytics: current?.analytics === true, ads: current?.ads === true });
      setOpen(true);
    };
    const saved = readConsent();
    // A resposta antiga sobre análise não responde sobre publicidade: pergunta de novo.
    if (!saved || (ads && saved.ads === undefined)) {
      show();
    }
    const reopen = () => {
      show();
      // Aberto a pedido: leva o foco ao aviso para quem navega por teclado.
      requestAnimationFrame(() => regionRef.current?.focus());
    };
    window.addEventListener(CONSENT_OPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
  }, [enabled, ads]);

  if (!enabled || !open) {
    return null;
  }

  const decide = (analytics: boolean, advertising: boolean) => {
    saveConsent(clarity && analytics, ads ? advertising : undefined);
    setOpen(false);
  };

  let copy = { title: "title", body: "body", accept: "accept" };
  if (both) {
    copy = { title: "mixedTitle", body: "mixedBody", accept: "acceptAll" };
  } else if (ads) {
    copy = { title: "adsTitle", body: "adsBody", accept: "adsAccept" };
  }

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
            {t(copy.title)}
          </h2>
          <p className="text-sm text-muted-foreground">
            {t.rich(copy.body, {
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
          {both && (
            <fieldset className="space-y-1">
              <legend className="sr-only">{t("mixedTitle")}</legend>
              {(["analytics", "ads"] as const).map((key) => (
                <label
                  key={key}
                  className="flex items-center gap-2 text-sm pointer-coarse:min-h-11"
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={choice[key]}
                    onChange={(e) => setChoice((c) => ({ ...c, [key]: e.target.checked }))}
                  />
                  {t(`${key}Label`)}
                </label>
              ))}
            </fieldset>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={() => decide(false, false)}>
              {t("reject")}
            </Button>
            {both && (
              <Button variant="outline" onClick={() => decide(choice.analytics, choice.ads)}>
                {t("save")}
              </Button>
            )}
            <Button variant="outline" onClick={() => decide(true, true)}>
              {t(copy.accept)}
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
