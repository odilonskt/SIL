import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import StatusPage from "./status-page";

// A tela é client (consulta a API a cada 30 s); este wrapper de servidor só existe
// para a rota pública ter título, descrição e canonical próprios (#700).
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Status");
  return {
    title: `${t("heading")} | SIL`,
    description: t("metaDescription"),
    alternates: { canonical: "/status" },
  };
}

export default function Page(): React.ReactElement {
  return <StatusPage />;
}
