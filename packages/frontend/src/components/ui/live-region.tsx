import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

/**
 * Anúncio para leitor de tela de mudanças sem navegação (contagem de resultados, carregando, salvo).
 * Renderize-o sempre (mesmo vazio) e troque só o texto; erros continuam em `Alert` (role="alert").
 */
export function LiveRegion({
  className,
  visible = false,
  ...props
}: Readonly<ComponentProps<"div"> & { visible?: boolean }>) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={cn(!visible && "sr-only", className)}
      {...props}
    />
  );
}
