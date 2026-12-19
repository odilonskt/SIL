"use client";

import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useTranslations } from "next-intl";

import { useSidebar } from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/**
 * Botão do menu no cabeçalho. No celular abre a gaveta (ícone de menu); no computador recolhe ou expande a barra
 * lateral e diz qual das duas vai fazer. `aria-expanded` acompanha o estado e o atalho Ctrl/⌘+B aparece na dica.
 */
export function HeaderMenuButton({ className }: Readonly<{ className?: string }>) {
  const t = useTranslations("Nav");
  const { toggleSidebar, isMobile, open, openMobile } = useSidebar();
  const expanded = isMobile ? openMobile : open;

  let label = t("openMenu");
  let Icon = Menu;
  if (!isMobile) {
    label = expanded ? t("collapseMenu") : t("expandMenu");
    Icon = expanded ? PanelLeftClose : PanelLeftOpen;
  }

  const button = (
    <button
      type="button"
      data-testid="header-menu"
      aria-label={label}
      aria-expanded={expanded}
      aria-keyshortcuts="Control+B Meta+B"
      onClick={toggleSidebar}
      className={cn(
        "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-transparent text-foreground transition-colors hover:border-border hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background active:scale-95 motion-reduce:active:scale-100 pointer-coarse:h-11 pointer-coarse:w-11",
        className
      )}
    >
      <Icon className="size-5 rtl:-scale-x-100" aria-hidden="true" />
    </button>
  );

  // No toque a dica não aparece (não há hover) e o atalho de teclado não serve.
  if (isMobile) {
    return button;
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      <TooltipContent side="bottom" align="start">
        {label}{" "}
        <kbd className="ms-1 rounded border border-border px-1 font-sans text-xs">
          {t("menuShortcut")}
        </kbd>
      </TooltipContent>
    </Tooltip>
  );
}
