import { cn } from "@/lib/utils";
import type { IconType } from "react-icons";
import type { LucideIcon } from "lucide-react";

interface IntegrationBadgeProps {
  icon?: IconType | LucideIcon;
  // Logo oficial da marca (arquivo em /public/logos) — usado quando não há
  // um ícone vetorial equivalente na nossa biblioteca de ícones.
  imageSrc?: string;
  // Cor oficial da marca (hex), pra ícones vetoriais que por padrão vêm
  // monocromáticos. Ícones cuja marca oficial é preto/branco (ex.: X,
  // TikTok) não recebem cor fixa — ficam com a cor do texto do tema, que já
  // se adapta sozinha ao dark mode.
  color?: string;
  label: string;
  className?: string;
}

export function IntegrationBadge({
  icon: Icon,
  imageSrc,
  color,
  label,
  className,
}: IntegrationBadgeProps) {
  return (
    <div
      className={cn(
        "flex w-40 flex-col items-center gap-3 rounded-2xl border border-border bg-card px-4 py-5 text-center shadow-sm transition-all duration-300 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md",
        className,
      )}
    >
      {imageSrc ? (
        // Fundo branco fixo (não um token de tema): o logo em si tem cores
        // fixas da marca e precisa de um fundo neutro claro pra continuar
        // legível no modo escuro, onde o cartão em volta fica escuro.
        <span className="flex h-12 w-full items-center justify-center rounded-lg bg-white p-2 shadow-inner ring-1 ring-black/5">
          {/* Decorativo: o nome da marca já aparece no texto logo abaixo. */}
          <img
            src={imageSrc}
            alt=""
            className="h-full max-h-8 w-auto object-contain"
          />
        </span>
      ) : Icon ? (
        <Icon
          className="h-8 w-8 text-foreground"
          style={color ? { color } : undefined}
          aria-hidden="true"
        />
      ) : null}
      <span className="text-sm font-medium text-card-foreground">
        {label}
      </span>
    </div>
  );
}
