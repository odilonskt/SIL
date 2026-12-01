import type { ReactNode } from "react";

import { SiteFooter } from "@/components/home/site-footer";
import { SiteHeader } from "@/components/home/site-header";

// Shell público único de /status, /status/confirm e /status/unsubscribe.
export default function StatusLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="min-h-dvh bg-background">
      <SiteHeader />
      {children}
      <SiteFooter />
    </div>
  );
}
