"use client";

import { ThemeProvider } from "next-themes";

import { AdPixels } from "../components/analytics/ad-pixels";
import { ClarityAnalytics } from "../components/analytics/clarity-analytics";
import { GoogleAnalytics } from "../components/analytics/google-analytics";
import { AuthProvider } from "../components/auth/auth-provider";
import { CookieConsent } from "../components/privacy/cookie-consent";

export function Providers({
  children,
  nonce,
}: Readonly<{
  children: React.ReactNode;
  nonce?: string;
}>) {
  return (
    <ThemeProvider
      nonce={nonce}
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
    >
      <AuthProvider>
        {children}
        <CookieConsent />
        <ClarityAnalytics />
        <GoogleAnalytics />
        <AdPixels />
      </AuthProvider>
    </ThemeProvider>
  );
}
