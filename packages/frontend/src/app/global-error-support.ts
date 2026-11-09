import { useSyncExternalStore } from "react";

import { defaultLocale, isLocale, localeCookieName, type Locale } from "@/i18n/config";

/** Chave que o next-themes grava no localStorage (o `ThemeProvider` de `providers.tsx` não define `storageKey`). */
const THEME_STORAGE_KEY = "theme";

/** Idioma do visitante sem next-intl: cookie `NEXT_LOCALE`, depois os idiomas do navegador, depois o padrão. */
export function detectLocale(cookie: string, languages: readonly string[]): Locale {
  const fromCookie = cookie
    .split(";")
    .map((part) => part.trim().split("="))
    .find(([name]) => name === localeCookieName)?.[1];
  if (fromCookie && isLocale(fromCookie)) {
    return fromCookie;
  }

  for (const language of languages) {
    const base = language.split("-")[0]?.toLowerCase();
    if (base && isLocale(base)) {
      return base;
    }
  }
  return defaultLocale;
}

/** Tema escuro como no resto do app: escolha salva do next-themes ("light" ou "dark") ou, no "system", a do sistema. */
export function detectDark(storedTheme: string | null, systemPrefersDark: boolean): boolean {
  if (storedTheme === "dark") {
    return true;
  }
  if (storedTheme === "light") {
    return false;
  }
  return systemPrefersDark;
}

function readStoredTheme(): string | null {
  try {
    return window.localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    // Armazenamento bloqueado (modo privado, política do navegador): cai no tema do sistema.
    return null;
  }
}

function readSystemPrefersDark(): boolean {
  return typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)").matches
    : false;
}

// Os valores não mudam durante a vida da tela: não há o que assinar.
const subscribeNever = (): (() => void) => () => undefined;

/**
 * Idioma e tema lidos do navegador. O snapshot de servidor é fixo (idioma padrão, tema claro), então a hidratação
 * bate com o HTML do servidor e o React troca para o valor real logo depois, sem `setState` dentro de efeito.
 */
export function useGlobalErrorEnvironment(): { locale: Locale; dark: boolean } {
  const locale = useSyncExternalStore(
    subscribeNever,
    () => detectLocale(document.cookie, [...navigator.languages, navigator.language]),
    () => defaultLocale
  );
  const dark = useSyncExternalStore(
    subscribeNever,
    () => detectDark(readStoredTheme(), readSystemPrefersDark()),
    () => false
  );
  return { locale, dark };
}
