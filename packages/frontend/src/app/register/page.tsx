import { Suspense } from "react";

import { Metadata } from "next";

import { parsePlanTier } from "@/lib/plan-tier";

import { RegisterForm } from "../../components/auth/register-form";

export const metadata: Metadata = {
  title: "Cadastro ",
  description: "Faça Cadastro  no Site",
};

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
