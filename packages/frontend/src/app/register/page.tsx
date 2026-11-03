import { Suspense } from "react";

import { Metadata } from "next";

import { RegisterForm } from "../../components/auth/register-form";

export const metadata: Metadata = {
  title: "Cadastro ",
  description: "Faça Cadastro  no Site",
};

export default function RegisterPage() {
  return (
    <Suspense>
      <RegisterForm />
    </Suspense>
  );
}
