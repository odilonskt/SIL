import type { ReactNode } from "react";

import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { RootProvider } from "fumadocs-ui/provider/next";
import { getTranslations } from "next-intl/server";

import { DocsLogo } from "@/components/brand/docs-logo";
import { docsSource } from "@/lib/source";

export default async function Layout({ children }: Readonly<{ children: ReactNode }>) {
  const t = await getTranslations("Nav");
  return (
    // O app já tem seu próprio ThemeProvider (next-themes) no layout raiz —
    // desligamos o do Fumadocs pra não duplicar o provider.
    <RootProvider theme={{ enabled: false }} search={{ enabled: false }}>
      <DocsLayout
        tree={docsSource.getPageTree()}
        nav={{ title: <DocsLogo label={t("brand")} section={t("docs")} />, url: "/" }}
        searchToggle={{ enabled: false }}
      >
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
