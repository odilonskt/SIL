import type { CSSProperties } from "react";

import type { LucideIcon } from "lucide-react";
import type { IconType } from "react-icons";

import { cn } from "@/lib/utils";

interface IntegrationBadgeProps {
  icon?: IconType | LucideIcon;
  // Logo oficial da marca (arquivo em /public/logos), usado quando não há ícone vetorial.
  imageSrc?: string;
  // Cor oficial da marca (ver integration-brands.ts): pinta o ícone e o destaque de hover. Sem ela, o card fica neutro.
  brandColor?: string;
  label: string;
  /** Selo opcional sob o nome (p.ex. "Em breve"); deixa o card mais apagado. */
  tag?: string;
  className?: string;
}

/**
 * Marca de integração: todo logo/ícone fica num chip claro fixo de mesma altura (as cores de marca precisam de
 * fundo claro também no tema escuro). No hover o card sobe, a borda e o anel do chip pegam `--brand` e o logo
 * gira de leve; ao clicar o card afunda. Só com `motion-safe`, sem scale nem sombra.
 */
export function IntegrationBadge({
  icon: Icon,
  imageSrc,
  brandColor,
  label,
  tag,
  className,
}: Readonly<IntegrationBadgeProps>) {
  let mark: React.ReactNode = null;
  if (imageSrc) {
    mark = (
      // Decorativo: o nome da marca aparece no texto logo abaixo. Sem loading="lazy": dentro do marquee
      // (overflow oculto) o lazy carrega tarde e o logo "estoura" na tela no meio da rolagem.
      <img
        src={imageSrc}
        alt=""
        decoding="async"
        className="h-full max-h-8 w-auto object-contain motion-safe:group-hover/badge:animate-logo-nudge"
      />
    );
  } else if (Icon) {
    mark = (
      <Icon
        className={cn(
          "h-7 w-7 motion-safe:group-hover/badge:animate-logo-nudge",
          // Chip claro fixo: o neutro precisa ser escuro nos dois temas (text-muted-foreground some no escuro).
          !brandColor && "text-black/60"
        )}
        style={brandColor ? { color: brandColor } : undefined}
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      style={brandColor ? ({ "--brand": brandColor } as CSSProperties) : undefined}
      // Elevação (-translate-y-1 = 4px) tira o card de baixo do ponteiro parado na borda inferior e o hover pisca.
      // O after (h-1, só no hover) devolve esses 4px à área do card enquanto ele está elevado.
      className={cn(
        "group/badge relative flex w-40 flex-col items-center gap-3 rounded-card border border-transparent bg-card p-card text-center text-muted-foreground [--brand:var(--muted-foreground)] transition-[translate,border-color,color] ease-out-soft duration-(--duration-ui) hover:border-(--brand) hover:text-foreground motion-safe:hover:-translate-y-1 motion-safe:hover:after:absolute motion-safe:hover:after:inset-x-0 motion-safe:hover:after:top-full motion-safe:hover:after:h-1 motion-safe:active:translate-y-0.5",
        className
      )}
    >
      <span className="flex h-12 w-full items-center justify-center rounded-lg bg-white p-2 ring-1 ring-border/60 transition-shadow ease-out-soft duration-(--duration-ui) group-hover/badge:ring-(--brand)">
        {mark}
      </span>
      <span className="text-sm font-medium">{label}</span>
      {tag ? (
        <span className="rounded-full border border-border px-2 py-0.5 text-sm">{tag}</span>
      ) : null}
    </div>
  );
}
