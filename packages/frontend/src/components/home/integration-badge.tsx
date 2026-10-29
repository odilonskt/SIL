import type { LucideIcon } from "lucide-react";
import type { IconType } from "react-icons";

import { cn } from "@/lib/utils";

interface IntegrationBadgeProps {
  icon?: IconType | LucideIcon;
  // Logo oficial da marca (arquivo em /public/logos), usado quando não há ícone vetorial.
  imageSrc?: string;
  label: string;
  className?: string;
}

/** Marca de integração neutra: ícones em `text-muted-foreground`, imagens em tons de cinza. */
export function IntegrationBadge({
  icon: Icon,
  imageSrc,
  label,
  className,
}: Readonly<IntegrationBadgeProps>) {
  let mark: React.ReactNode = null;
  if (imageSrc) {
    mark = (
      // Chip claro fixo: os arquivos têm cores próprias e precisam de fundo claro no tema escuro.
      <span className="flex h-12 w-full items-center justify-center rounded-md bg-white p-2 ring-1 ring-border">
        {/* Decorativo: o nome da marca aparece no texto logo abaixo. */}
        <img
          src={imageSrc}
          alt=""
          className="h-full max-h-8 w-auto object-contain grayscale transition-[filter] group-hover/badge:grayscale-0"
        />
      </span>
    );
  } else if (Icon) {
    mark = <Icon className="h-8 w-8" aria-hidden="true" />;
  }

  return (
    <div
      className={cn(
        "group/badge flex w-40 flex-col items-center gap-3 rounded-xl border border-border bg-card p-card text-center text-muted-foreground transition-colors hover:text-foreground",
        className
      )}
    >
      {mark}
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}
