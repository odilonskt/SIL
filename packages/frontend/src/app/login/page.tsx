import { Metadata } from "next";

import { LoginForm } from "@/components/auth/login-form";

export const metadata: Metadata = {
  title: "Login | FeedBack Pro",
  description: "Faça login na sua conta",
};

export default function LoginPage() {
  return <LoginForm />;
}
