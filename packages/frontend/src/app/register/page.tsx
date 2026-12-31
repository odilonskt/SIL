import { Suspense } from "react";

import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { parsePlanTier } from "@/lib/plan-tier";

import { RegisterForm } from "../../components/auth/register-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Auth.register");
  return { title: `${t("title")} | SIL`, description: t("subtitle") };
}

export default async function RegisterPage({
  searchParams,
}: Readonly<{ searchParams: Promise<{ plan?: string | string[]; cycle?: string | string[] }> }>) {
  const { plan, cycle } = await searchParams;
  return (
    <Suspense>
      <RegisterForm plan={parsePlanTier(plan)} cycle={cycle === "YEARLY" ? "YEARLY" : "MONTHLY"} />
    </Suspense>
  );
}
