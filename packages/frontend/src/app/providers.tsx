"use client";

import { LazyMotion } from "motion/react";
import { ThemeProvider } from "next-themes";

import { AuthProvider } from "../components/auth/auth-provider";

// Componentes com `m.*` animam só depois que este chunk chega; até lá renderizam o estado final, sem salto.
const loadMotionFeatures = () => import("@/lib/motion-features").then((mod) => mod.default);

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
      <LazyMotion features={loadMotionFeatures}>
        <AuthProvider>{children}</AuthProvider>
      </LazyMotion>
    </ThemeProvider>
  );
}
