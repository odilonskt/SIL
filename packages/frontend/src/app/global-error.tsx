"use client";

import "./globals.css";

import { GlobalErrorDocument } from "./global-error-screen";
import { useGlobalErrorEnvironment } from "./global-error-support";

/**
 * Último recurso: entra quando o próprio layout raiz quebra. Por isso substitui o documento inteiro (com o CSS
 * importado aqui) e não tem o provider de i18n nem o `ThemeProvider`: idioma e tema vêm do navegador
 * (`global-error-support.ts`). Só `retry` é lido; o erro nunca é exibido.
 */
export default function GlobalError({ retry }: Readonly<{ retry: () => void }>) {
  const { locale, dark } = useGlobalErrorEnvironment();

  return <GlobalErrorDocument locale={locale} dark={dark} retry={retry} />;
}
