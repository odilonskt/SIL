"use client";

import { useEffect, useState } from "react";

import { usePathname } from "next/navigation";

import { CONSENT_CHANGED_EVENT, readConsent, type ConsentDecision } from "@/lib/consent";
import { adsAllowed, startAds, stopAds, trackAd } from "@/lib/pixels";

/** Liga os pixels de anúncios conforme a tela e o consentimento; os eventos de compra saem da tela de cobrança. */
export function AdPixels() {
  const pathname = usePathname();
  const [ads, setAds] = useState<boolean | undefined>(undefined);

  useEffect(() => {
    setAds(readConsent()?.ads);
    const onChange = (e: Event) => setAds((e as CustomEvent<ConsentDecision>).detail.ads);
    window.addEventListener(CONSENT_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, onChange);
  }, []);

  useEffect(() => {
    if (ads !== true || !adsAllowed()) {
      stopAds(ads === false);
      return;
    }
    startAds();
    if (pathname === "/precos") {
      trackAd({ name: "pricing_view" });
    }
  }, [ads, pathname]);

  return null;
}
