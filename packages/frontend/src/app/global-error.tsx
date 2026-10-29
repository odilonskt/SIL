"use client";

import { useEffect, useState } from "react";

import { createTranslator, type AbstractIntlMessages } from "next-intl";

import "./globals.css";
import { BoundaryScreen } from "@/components/layout/boundary-screen";
import { Button } from "@/components/ui/button";
import {
  defaultLocale,
  getLocaleDirection,
  isLocale,
  localeCookieName,
  type Locale,
} from "@/i18n/config";

type Copy = Record<"title" | "description" | "retry" | "home" | "dashboard", string>;

// Idioma padrão embutido: primeiro quadro e falha do carregamento. Igual a `RouteError` em pt.json (testado).
export const fallbackMessages: Copy = {
  title: "Algo deu errado",
  description:
    "Não foi possível exibir esta tela. Tente novamente; se continuar, volte mais tarde.",
  retry: "Tentar novamente",
  home: "Ir para o início",
  dashboard: "Ir para o painel",
};

function detectLocale(): Locale {
  const cookie = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${localeCookieName}=`))
    ?.split("=")[1];
  if (cookie && isLocale(cookie)) {
    return cookie;
  }
  const preferred = navigator.language.split("-")[0];
  return isLocale(preferred) ? preferred : defaultLocale;
}

// Mesma regra do next-themes (chave "theme"); sem script inline por causa da CSP.
function prefersDark(): boolean {
  const stored = localStorage.getItem("theme");
  if (stored === "dark" || stored === "light") {
    return stored === "dark";
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false;
}

export default function GlobalError({
  error,
  retry,
  reset,
}: {
  readonly error: Error & { digest?: string };
  // Como em `error.tsx` (D5, #244): `retry` refaz a busca; `reset` só limpa o erro e fica de reserva.
  readonly retry?: () => void;
  readonly reset?: () => void;
}) {
  const [locale, setLocale] = useState<Locale>(defaultLocale);
  const [copy, setCopy] = useState<Copy>(fallbackMessages);

  useEffect(() => {
    // Só no console do navegador: nada é enviado a serviço externo (consentimento, #228).
    console.error(error);
  }, [error]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", prefersDark());

    const detected = detectLocale();
    setLocale(detected);
    if (detected === defaultLocale) {
      return;
    }
    let cancelled = false;
    import(`../../messages/${detected}.json`)
      .then((module: { default: Record<string, unknown> }) => {
        const t = createTranslator({
          locale: detected,
          messages: module.default as AbstractIntlMessages,
          namespace: "RouteError",
        }) as unknown as (key: keyof Copy) => string;
        if (!cancelled) {
          setCopy({
            title: t("title"),
            description: t("description"),
            retry: t("retry"),
            home: t("home"),
            dashboard: t("dashboard"),
          });
        }
      })
      .catch(() => undefined); // mantém o texto de reserva
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <html lang={locale} dir={getLocaleDirection(locale)} suppressHydrationWarning>
      <body>
        <BoundaryScreen
          role="alert"
          title={copy.title}
          description={copy.description}
          homeLabel={copy.home}
          dashboardLabel={copy.dashboard}
        >
          <Button type="button" onClick={retry ?? reset}>
            {copy.retry}
          </Button>
        </BoundaryScreen>
      </body>
    </html>
  );
}
