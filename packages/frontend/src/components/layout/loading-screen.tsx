"use client";

import { useEffect, useState } from "react";

import { Bot, CheckCircle2, Link2, Search, Tag, type LucideIcon } from "lucide-react";
import { useTranslations } from "next-intl";

import { BrandLogo } from "@/components/brand/brand-logo";
import { cn } from "@/lib/utils";

const STAGES: readonly {
  key: "loadingStep1" | "loadingStep2" | "loadingStep3" | "loadingStep4";
  icon: LucideIcon;
}[] = [
  { key: "loadingStep1", icon: Search },
  { key: "loadingStep2", icon: Link2 },
  { key: "loadingStep3", icon: Bot },
  { key: "loadingStep4", icon: CheckCircle2 },
];

/** A barra anda rápido no começo e desacelera; nunca passa de 92%, porque o fim real é a página chegar. */
const MAX_PROGRESS = 92;
const TICK_MS = 250;

/**
 * Tela de carregamento com barra e etapas do que o SIL faz (ofertas, links, bots). O andamento é uma estimativa
 * visual, não um percentual real: por isso a barra não mostra número, e o leitor de tela recebe só "Carregando".
 * Com movimento reduzido, some o balanço e o brilho (classes `motion-reduce`); a barra só muda de largura.
 */
export function LoadingScreen({ className }: Readonly<{ className?: string }>): React.JSX.Element {
  const t = useTranslations("States");
  const tNav = useTranslations("Nav");
  const [progress, setProgress] = useState(6);

  useEffect(() => {
    const id = window.setInterval(() => {
      setProgress((current) => current + (MAX_PROGRESS - current) * 0.07);
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, []);

  const stage = Math.min(STAGES.length - 1, Math.floor(progress / (MAX_PROGRESS / STAGES.length)));

  return (
    <div
      role="status"
      className={cn(
        "mx-auto flex min-h-[70dvh] w-full max-w-md flex-col items-center justify-center gap-8 px-gutter text-center",
        className
      )}
    >
      <span className="sr-only">{t("loading")}</span>

      <span className="glow-primary loader-float inline-flex rounded-2xl bg-primary p-4 text-primary-foreground">
        <BrandLogo variant="icon" label={tNav("brand")} iconClassName="h-10 w-10" />
      </span>

      <div className="w-full space-y-4" aria-hidden="true">
        <p className="min-h-6 text-base font-medium">{t(STAGES[stage].key)}</p>

        <div className="relative pt-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="relative h-full rounded-full bg-primary transition-[width] duration-300 ease-out motion-reduce:transition-none"
              style={{ width: `${progress}%` }}
            >
              <span className="loader-shine absolute inset-0 rounded-full" />
            </div>
          </div>
          {/* Etiqueta de preço que "viaja" na ponta da barra: remete a oferta e some do caminho ao chegar. */}
          <span
            className="absolute top-0 -translate-x-1/2 transition-[left] duration-300 ease-out motion-reduce:transition-none"
            style={{ left: `${progress}%` }}
          >
            <Tag className="size-4 text-primary" />
          </span>
        </div>

        <ol className="flex justify-between gap-2 text-xs text-muted-foreground">
          {STAGES.map(({ key, icon: Icon }, index) => (
            <li
              key={key}
              className={cn(
                "flex flex-1 flex-col items-center gap-1 transition-colors",
                index <= stage && "text-foreground"
              )}
            >
              <Icon className="size-4" />
              <span
                className={cn("size-1.5 rounded-full", index <= stage ? "bg-primary" : "bg-muted")}
              />
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
