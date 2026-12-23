"use client";

import { Button } from "@/components/ui/button";

/** Volta no histórico: recarregar uma tela `/erro/<código>` só mostraria o mesmo erro. */
export function BackButton({ label, className }: Readonly<{ label: string; className?: string }>) {
  return (
    <Button className={className} onClick={() => window.history.back()}>
      {label}
    </Button>
  );
}
