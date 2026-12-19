"use client";

import { useEffect, useRef, useState } from "react";

import { Laptop, Moon, Sun } from "lucide-react";
import { useTranslations } from "next-intl";
import { useTheme } from "next-themes";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { runThemeTransition } from "@/lib/theme-transition";

export type ThemeOption = "system" | "light" | "dark";

// As chaves são de `Nav` (messages/*.json): o rótulo acompanha o idioma da página.
export const THEME_OPTIONS: {
  value: ThemeOption;
  labelKey: "themeSystem" | "themeLight" | "themeDark";
  icon: typeof Sun;
}[] = [
  { value: "system", labelKey: "themeSystem", icon: Laptop },
  { value: "light", labelKey: "themeLight", icon: Sun },
  { value: "dark", labelKey: "themeDark", icon: Moon },
];

/**
 * Dropdown de 3 opções (sistema/claro/escuro) sobre o next-themes — em vez
 * de um botão de alternância binária, que nunca deixava a pessoa voltar a
 * seguir o tema do sistema depois de escolher manualmente uma vez.
 */
export function ThemeToggleButton() {
  const { theme, setTheme } = useTheme();
  const t = useTranslations("Nav");
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  // Evita mismatch de hidratação: o tema real só é conhecido no cliente.
  useEffect(() => setMounted(true), []);

  if (!mounted) {
    return <div className="h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11" aria-hidden="true" />;
  }

  const current = THEME_OPTIONS.find((option) => option.value === theme) ?? THEME_OPTIONS[0];
  const CurrentIcon = current.icon;
  // Diz o tema atual no próprio nome do botão: sem o texto visível, o leitor de tela só diria "Tema".
  const triggerLabel = `${t("themeLabel")}: ${t(current.labelKey)}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        ref={triggerRef}
        aria-label={triggerLabel}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md pointer-coarse:h-11 pointer-coarse:w-11 text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
      >
        <CurrentIcon className="h-4 w-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {THEME_OPTIONS.map((option) => {
          const Icon = option.icon;
          return (
            <DropdownMenuItem
              key={option.value}
              onSelect={() => runThemeTransition(triggerRef.current, () => setTheme(option.value))}
              aria-current={option.value === theme ? "true" : undefined}
              className="gap-2"
            >
              <Icon className="h-4 w-4" aria-hidden="true" />
              {t(option.labelKey)}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
