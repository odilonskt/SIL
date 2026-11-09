import { BrandLogo } from "@/components/brand/brand-logo";
import { Button } from "@/components/ui/button";
import { getLocaleDirection, type Locale } from "@/i18n/config";

import { globalErrorMessages, type GlobalErrorMessages } from "./global-error-messages";

/**
 * Conteúdo da tela de último recurso. Não recebe o erro: a mensagem dele nunca é exibida, para não vazar detalhes
 * internos. `role="alert"` faz o leitor de tela anunciar a falha assim que a tela aparece.
 */
export function GlobalErrorScreen({
  messages,
  retry,
}: Readonly<{ messages: GlobalErrorMessages; retry: () => void }>) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-gutter text-center">
      <BrandLogo label="SIL" />
      <div role="alert" className="flex flex-col items-center gap-4">
        <h1 className="text-balance text-3xl font-semibold tracking-tight">{messages.title}</h1>
        <p className="text-muted-foreground">{messages.description}</p>
      </div>
      <Button onClick={() => retry()}>{messages.retry}</Button>
    </main>
  );
}

/** Documento completo: o `global-error` substitui o layout raiz, então define `<html>` (idioma, direção, tema) e `<body>`. */
export function GlobalErrorDocument({
  locale,
  dark,
  retry,
}: Readonly<{ locale: Locale; dark: boolean; retry: () => void }>) {
  return (
    <html lang={locale} dir={getLocaleDirection(locale)} className={dark ? "dark" : undefined}>
      <body>
        <GlobalErrorScreen messages={globalErrorMessages[locale]} retry={retry} />
      </body>
    </html>
  );
}
