"use client";

import { Button } from "@/components/ui/button";

/** Volta no histórico; aberta direto ou em aba nova, a tela não tem para onde voltar e vai ao início. */
export function BackButton({ label, className }: Readonly<{ label: string; className?: string }>) {
  const goBack = () => {
    if (window.history.length > 1) {
      window.history.back();
    } else {
      window.location.assign("/");
    }
  };

  return (
    <Button className={className} onClick={goBack}>
      {label}
    </Button>
  );
}
