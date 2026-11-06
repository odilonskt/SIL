"use client";

import { useEffect, useState } from "react";

import { defaultLocale, getLocaleDirection, isLocale, localeCookieName } from "@/i18n/config";

const fallback = {
  errorTitle: "Algo deu errado",
  errorDescription: "Não foi possível carregar esta página. Tente novamente.",
  retry: "Tentar novamente",
};

function detectLocale() {
  const cookie = document.cookie
    .split("; ")
    .find((c) => c.startsWith(`${localeCookieName}=`))
    ?.split("=")[1];
  const preferred = cookie ?? navigator.language.split("-")[0] ?? defaultLocale;
  return isLocale(preferred) ? preferred : defaultLocale;
}

// Substitui o layout raiz (sem next-intl, tema nem globals.css): traduz sozinho, estilo inline,
// e nunca lê o erro, para não vazar detalhes internos.
export default function GlobalError({ retry }: Readonly<{ retry: () => void }>) {
  const [locale, setLocale] = useState(defaultLocale);
  const [text, setText] = useState(fallback);

  useEffect(() => {
    const next = detectLocale();
    void import(`../../messages/${next}.json`).then(
      (m: { default: { States: typeof fallback } }) => {
        setLocale(next);
        setText(m.default.States);
      }
    );
  }, []);

  return (
    <html lang={locale} dir={getLocaleDirection(locale)}>
      <body style={{ margin: 0, fontFamily: "system-ui, sans-serif", colorScheme: "light dark" }}>
        <main
          style={{
            minHeight: "100dvh",
            maxWidth: "28rem",
            margin: "0 auto",
            padding: "1.5rem",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "1rem",
            textAlign: "center",
          }}
        >
          <div role="alert">
            <h1 style={{ fontSize: "1.875rem", fontWeight: 600 }}>{text.errorTitle}</h1>
            <p>{text.errorDescription}</p>
          </div>
          <button type="button" onClick={() => retry()} style={{ padding: "0.5rem 1rem" }}>
            {text.retry}
          </button>
        </main>
      </body>
    </html>
  );
}
