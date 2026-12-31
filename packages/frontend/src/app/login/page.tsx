import { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { LoginForm } from "@/components/auth/login-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("Auth.login");
  return { title: `${t("title")} | SIL`, description: t("subtitle") };
}

export default function LoginPage() {
  return <LoginForm />;
}
