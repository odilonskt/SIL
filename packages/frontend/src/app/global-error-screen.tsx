import { TriangleAlert } from "lucide-react";

import { BrandLogo } from "@/components/brand/brand-logo";
import { STATUS_ACTION_CLASS, StatusScreen } from "@/components/status-screen";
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
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-gutter">
      <BrandLogo label="SIL" />
      <StatusScreen
        alert
        linkAs="a"
        icon={TriangleAlert}
        label={messages.label}
        title={messages.title}
        text={messages.description}
        action={
          <Button className={STATUS_ACTION_CLASS} onClick={() => retry()}>
            {messages.retry}
          </Button>
        }
        links={[
          { href: "/", label: messages.home },
          { href: "/support", label: messages.help },
        ]}
      />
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
