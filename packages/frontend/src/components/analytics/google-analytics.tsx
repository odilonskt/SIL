"use client";

import { useEffect, useState } from "react";

import { usePathname } from "next/navigation";

import { CONSENT_CHANGED_EVENT, readConsent, type ConsentDecision } from "@/lib/consent";
import { gaAllowed, stopGa, trackGa } from "@/lib/ga";

/** Liga o GA4 conforme o consentimento e a tela, e conta uma página vista por navegação. */
export function GoogleAnalytics() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<ConsentDecision | null>(null);

  useEffect(() => {
    setConsent(readConsent());
    const onChange = (e: Event) => setConsent((e as CustomEvent<ConsentDecision>).detail);
    window.addEventListener(CONSENT_CHANGED_EVENT, onChange);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, onChange);
  }, []);

  const analytics = consent?.analytics;

  useEffect(() => {
    if (!gaAllowed()) {
      stopGa(analytics === false);
      return;
    }
    trackGa({ name: "page_view" });
  }, [analytics, pathname]);

  return null;
}
