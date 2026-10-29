import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import type { Locale } from "@/i18n/config";

export type Messages = Record<string, Record<string, string>>;

export async function loadMessages(locale: Locale): Promise<Messages> {
  return ((await import(`../../messages/${locale}.json`)) as { default: Messages }).default;
}

export async function renderWithIntl(ui: React.ReactElement, locale: Locale = "pt") {
  const messages = await loadMessages(locale);
  return {
    messages,
    ...render(
      <NextIntlClientProvider locale={locale} messages={messages}>
        {ui}
      </NextIntlClientProvider>
    ),
  };
}
