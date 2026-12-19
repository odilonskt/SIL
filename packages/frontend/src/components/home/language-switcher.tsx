"use client";

import { useTransition } from "react";

import { Globe } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { locales, localeCookieName, type Locale } from "@/i18n/config";

export const LOCALE_LABELS: Record<Locale, string> = {
  pt: "Português",
  en: "English",
  es: "Español",
  zh: "中文",
  ja: "日本語",
  ko: "한국어",
  ar: "العربية",
};

/** `showLabel`: mostra o nome do idioma também em telas estreitas (uso dentro do painel do menu). */
/** Troca o idioma pelo cookie e recarrega os dados do servidor; usado aqui e no menu da conta. */
export function useLocaleSwitch() {
  const locale = useLocale() as Locale;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function selectLocale(next: Locale) {
    if (next === locale) {
      return;
    }
    document.cookie = `${localeCookieName}=${next};path=/;max-age=31536000;samesite=lax${location.protocol === "https:" ? ";secure" : ""}`;
    startTransition(() => {
      router.refresh();
    });
  }

  return { locale, isPending, selectLocale };
}

export function LanguageSwitcher({ showLabel = false }: Readonly<{ showLabel?: boolean }>) {
  const t = useTranslations("Nav");
  const { locale, isPending, selectLocale } = useLocaleSwitch();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`${t("languageLabel")}: ${LOCALE_LABELS[locale]}`}
        disabled={isPending}
        className="inline-flex h-9 items-center pointer-coarse:h-11 pointer-coarse:min-w-11 justify-center gap-1.5 rounded-md px-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
      >
        <Globe className="h-4 w-4" aria-hidden="true" />
        <span className={showLabel ? undefined : "hidden sm:inline"}>{LOCALE_LABELS[locale]}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {locales.map((code) => (
          <DropdownMenuItem
            key={code}
            onSelect={() => selectLocale(code)}
            aria-current={code === locale ? "true" : undefined}
          >
            {LOCALE_LABELS[code]}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
