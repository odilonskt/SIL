import type { ReactElement } from "react";

import { render, type RenderResult } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";

import ar from "../../messages/ar.json";
import en from "../../messages/en.json";
import pt from "../../messages/pt.json";

const catalogs = { pt, en, ar };

export function renderWithIntl(
  ui: ReactElement,
  locale: keyof typeof catalogs = "pt"
): RenderResult {
  return render(
    <NextIntlClientProvider locale={locale} messages={catalogs[locale]}>
      {ui}
    </NextIntlClientProvider>
  );
}
