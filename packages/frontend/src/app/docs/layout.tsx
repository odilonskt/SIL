import type { ReactNode } from "react";

import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { RootProvider } from "fumadocs-ui/provider/next";
import { LayoutDashboard, LifeBuoy } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { DocsLogo } from "@/components/brand/docs-logo";
import { docsSource } from "@/lib/source";

export default async function Layout({ children }: Readonly<{ children: ReactNode }>) {
  const t = await getTranslations("Nav");
  const tItems = await getTranslations("Nav.navItems");
  return (
    // O app já tem seu próprio ThemeProvider (next-themes) no layout raiz —
    // desligamos o do Fumadocs pra não duplicar o provider.
    <RootProvider theme={{ enabled: false }} search={{ enabled: false }}>
      <DocsLayout
        tree={docsSource.getPageTree()}
        nav={{ title: <DocsLogo label={t("brand")} section={t("docs")} />, url: "/" }}
        searchToggle={{ enabled: false }}
        // Atalhos de volta ao produto: quem chega pelo menu "Ajuda" do painel volta sem procurar.
        links={[
          {
            text: tItems("dashboard"),
            url: "/dashboard",
            icon: <LayoutDashboard aria-hidden="true" />,
          },
          { text: tItems("support"), url: "/support", icon: <LifeBuoy aria-hidden="true" /> },
        ]}
      >
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
