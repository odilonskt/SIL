"use client";

import { useEffect, useId, useState } from "react";

import { Cookie } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { getClarityProjectId } from "@/lib/clarity";
import { CONSENT_OPEN_EVENT, readConsent, saveConsent } from "@/lib/consent";
import { getGoogleTagId, hasAnalytics } from "@/lib/ga";
import { getAdsConfig, hasAds } from "@/lib/pixels";

/**
 * Aviso de cookies não essenciais, com o modal de preferências. O aviso só aparece quando existe algo não essencial
 * para ligar (Clarity, Google Analytics ou pixel de anúncio configurado) e a pessoa ainda não decidiu; o modal abre
 * por "Personalizar" ou pelo link "Privacidade e cookies", com cada finalidade marcada à parte. Aceitar e recusar têm
 * o mesmo peso visual: recusar não pode ser mais difícil.
 */
export function CookieConsent() {
  const t = useTranslations("CookieConsent");
  const clarity = !!getClarityProjectId();
  const ga = !!getGoogleTagId();
  const analyticsOn = hasAnalytics();
  const ads = hasAds();
  const enabled = analyticsOn || ads;
  const both = analyticsOn && ads;
  const [open, setOpen] = useState(false);
  const [details, setDetails] = useState(false);
  const [choice, setChoice] = useState({ analytics: false, ads: false });
  const titleId = useId();

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const prefill = () => {
      const current = readConsent();
      // Caixa nunca vem marcada para o GA com um "sim" dado antes de ele ser citado.
      const analytics = current?.analytics === true && (!ga || current.ga === true);
      setChoice({ analytics, ads: current?.ads === true });
    };
    const saved = readConsent();
    // A resposta antiga sobre análise não responde sobre publicidade nem sobre o GA: pergunta de novo.
    if (!saved || (ads && saved.ads === undefined) || (ga && saved.ga === undefined)) {
      prefill();
      setOpen(true);
    }
    const reopen = () => {
      prefill();
      setDetails(true);
    };
    window.addEventListener(CONSENT_OPEN_EVENT, reopen);
    return () => window.removeEventListener(CONSENT_OPEN_EVENT, reopen);
  }, [enabled, ads, ga]);

  if (!enabled || (!open && !details)) {
    return null;
  }

  const decide = (analytics: boolean, advertising: boolean) => {
    saveConsent(analyticsOn && analytics, ads ? advertising : undefined, ga ? true : undefined);
    setOpen(false);
    setDetails(false);
  };

  // Só com o GA o texto não pode falar do Clarity; com os dois, o GA entra como frase a mais.
  const gaOnly = ga && !clarity;
  let copy = { title: "title", body: gaOnly ? "gaBody" : "body", accept: "accept" };
  if (both) {
    copy = { title: "mixedTitle", body: gaOnly ? "gaMixedBody" : "mixedBody", accept: "acceptAll" };
  } else if (ads) {
    copy = { title: "adsTitle", body: "adsBody", accept: "adsAccept" };
  }

  const link = (chunks: React.ReactNode) => (
    <Link href="/privacy" className="font-medium text-foreground underline underline-offset-4">
      {chunks}
    </Link>
  );
  const { metaPixelId, googleAdsId } = getAdsConfig();
  const categories = [
    {
      key: "analytics" as const,
      shown: analyticsOn,
      tools: [clarity && "Microsoft Clarity", ga && "Google Analytics"],
    },
    {
      key: "ads" as const,
      shown: ads,
      tools: [metaPixelId && "Meta", googleAdsId && "Google Ads"],
    },
  ].filter((category) => category.shown);

  return (
    <>
      {open && !details && (
        <section
          // Acima do dock do celular (abaixo de md), que ocupa o rodapé da tela.
          aria-labelledby={titleId}
          className="fixed inset-x-3 bottom-24 z-50 mx-auto max-w-xl rounded-2xl border border-border bg-popover p-4 text-popover-foreground shadow-lg sm:inset-x-6 sm:p-5 md:bottom-6"
        >
          <div className="flex gap-3">
            <Cookie className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <div className="space-y-3">
              <h2 id={titleId} className="text-sm font-semibold">
                {t(copy.title)}
              </h2>
              <p className="text-sm text-muted-foreground">
                {t.rich(copy.body, { link })}
                {ga && clarity && ` ${t("gaNote")}`}
              </p>
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button variant="outline" onClick={() => decide(false, false)}>
                  {t("reject")}
                </Button>
                <Button variant="outline" onClick={() => setDetails(true)}>
                  {t("customize")}
                </Button>
                <Button variant="outline" onClick={() => decide(true, true)}>
                  {t(copy.accept)}
                </Button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Fechar sem escolher não grava nada: o aviso continua, se ainda não houve decisão. */}
      <Dialog open={details} onOpenChange={setDetails}>
        <DialogContent closeLabel={t("close")}>
          <DialogHeader>
            <DialogTitle>{t("modalTitle")}</DialogTitle>
            <DialogDescription>{t.rich("modalBody", { link })}</DialogDescription>
          </DialogHeader>

          <ul className="space-y-3">
            <li className="space-y-1 rounded-xl border border-border p-3">
              <p className="flex justify-between gap-3 text-sm font-medium">
                {t("essentialLabel")}
                <span className="text-muted-foreground">{t("alwaysOn")}</span>
              </p>
              <p className="text-sm text-muted-foreground">{t("essentialDetail")}</p>
            </li>
            {categories.map(({ key, tools }) => (
              <li key={key} className="space-y-1 rounded-xl border border-border p-3">
                <label className="flex items-center justify-between gap-3 text-sm font-medium pointer-coarse:min-h-11">
                  {t(`${key}Label`)}
                  <input
                    type="checkbox"
                    className="size-5 accent-primary"
                    aria-describedby={`${titleId}-${key}`}
                    checked={choice[key]}
                    onChange={(e) => setChoice((c) => ({ ...c, [key]: e.target.checked }))}
                  />
                </label>
                <p id={`${titleId}-${key}`} className="text-sm text-muted-foreground">
                  {t(`${key}Detail`)} {t("tools", { list: tools.filter(Boolean).join(", ") })}
                </p>
              </li>
            ))}
          </ul>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => decide(false, false)}>
              {t("reject")}
            </Button>
            <Button variant="outline" onClick={() => decide(choice.analytics, choice.ads)}>
              {t("save")}
            </Button>
            <Button variant="outline" onClick={() => decide(true, true)}>
              {t("acceptAll")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
