import { Metadata } from "next";

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export const metadata: Metadata = {
  title: "Esqueci minha senha | FeedBack Pro",
  description: "Solicite a redefinição da sua senha",
};

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm />;
}
