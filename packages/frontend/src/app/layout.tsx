import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale } from "next-intl/server";

import "./globals.css";
import { getLocaleDirection, type Locale } from "@/i18n/config";

import { Providers } from "./providers";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "SIL | Automação de marketing de afiliados",
  description:
    "Plataforma de automação de marketing de afiliados: produtos, links, campanhas e automações de publicação",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const locale = await getLocale();
  // Nonce criado em src/proxy.ts; o script inline do next-themes precisa dele para passar na CSP.
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html lang={locale} dir={getLocaleDirection(locale as Locale)} suppressHydrationWarning>
      <body className={inter.variable}>
        <NextIntlClientProvider>
          <Providers nonce={nonce}>{children}</Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
