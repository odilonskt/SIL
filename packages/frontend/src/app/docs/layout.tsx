import type { ReactNode } from "react";

import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { RootProvider } from "fumadocs-ui/provider/next";
import { LayoutDashboard, LifeBuoy } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { DocsLogo } from "@/components/brand/docs-logo";
import { docsSource } from "@/lib/source";

// Textos da interface do Fumadocs em português (o conteúdo das docs é pt-BR).
const DOCS_UI_PT: Record<string, string> = {
  "On this page(table of contents)": "Nesta página",
  "No Headings(table of contents)": "Sem títulos",
  "Next Page(pagination)": "Próxima",
  "Previous Page(pagination)": "Anterior",
  "Collapse Sidebar(sidebar)(aria-label)": "Recolher menu",
  "Open Sidebar(sidebar)(aria-label)": "Abrir menu",
  "Close Sidebar(sidebar)(aria-label)": "Fechar menu",
  "Toggle Theme(theme switcher)(aria-label)": "Alternar tema",
  "Light(theme switcher)(aria-label)": "Claro",
  "Dark(theme switcher)(aria-label)": "Escuro",
  "System(theme switcher)(aria-label)": "Sistema",
  "Copy Anchor Link(heading anchor)(aria-label)": "Copiar link do título",
  "Copied Anchor Link(heading anchor)(aria-label)": "Link copiado",
  "Copy Link(accordion)(aria-label)": "Copiar link",
  "Copied Link(accordion)(aria-label)": "Link copiado",
  "Skip to Content(skip link)": "Pular para o conteúdo",
};

export default async function Layout({ children }: Readonly<{ children: ReactNode }>) {
  const t = await getTranslations("Nav");
  const tItems = await getTranslations("Nav.navItems");
  return (
    // O app já tem seu próprio ThemeProvider (next-themes) no layout raiz —
    // desligamos o do Fumadocs pra não duplicar o provider.
    <RootProvider
      theme={{ enabled: false }}
      search={{ enabled: false }}
      i18n={{ locale: "pt", translations: DOCS_UI_PT }}
    >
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
