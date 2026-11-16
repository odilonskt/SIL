import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { headers } from "next/headers";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";

import "./globals.css";
import { getLocaleDirection, type Locale } from "@/i18n/config";
import { getSiteUrl, getVerification, OG_LOCALES, SITE_NAME } from "@/lib/seo";

import { Providers } from "./providers";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = await getTranslations("Seo");
  const title = t("title");
  const description = t("description");

  return {
    metadataBase: new URL(getSiteUrl()),
    // Sem title.template: as páginas já definem o título completo ("X | SIL").
    title,
    description,
    // Google ignora meta keywords; Bing e outros buscadores ainda leem. O peso real está em título, descrição e títulos de seção.
    keywords: t("keywords").split(",").map((k) => k.trim()),
    applicationName: SITE_NAME,
    verification: getVerification(),
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title,
      description,
      locale: OG_LOCALES[locale],
    },
    twitter: { card: "summary", title, description },
  };
}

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
