import type { ReactNode } from "react";

import { DocsLayout } from "fumadocs-ui/layouts/docs";
import { RootProvider } from "fumadocs-ui/provider/next";

import { docsSource } from "@/lib/source";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    // O app já tem seu próprio ThemeProvider (next-themes) no layout raiz —
    // desligamos o do Fumadocs pra não duplicar o provider.
    <RootProvider theme={{ enabled: false }} search={{ enabled: false }}>
      <DocsLayout
        tree={docsSource.getPageTree()}
        nav={{ title: "FeedBack Pro", url: "/" }}
        searchToggle={{ enabled: false }}
      >
        {children}
      </DocsLayout>
    </RootProvider>
  );
}
