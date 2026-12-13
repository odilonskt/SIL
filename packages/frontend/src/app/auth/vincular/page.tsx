import { Metadata } from "next";

import { LinkAccount } from "@/components/auth/link-account";

export const metadata: Metadata = {
  title: "Vincular conta | SIL",
  description: "Confirme o vínculo da sua conta com o Google",
  // O token vai na URL: sem Referer para nenhum recurso da página e fora dos buscadores.
  robots: { index: false },
  referrer: "no-referrer",
};

export default async function LinkAccountPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ token?: string | string[] }> }>) {
  const { token } = await searchParams;
  return <LinkAccount token={typeof token === "string" ? token : ""} />;
}
