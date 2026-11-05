// 7 idiomas suportados pela geração de copy por IA (mesma lista usada em
// várias specs do frontend: ar, en, es, ja, ko, pt, zh). Conjunto FECHADO —
// nunca aceitar um locale fora desta lista (deny-by-default).
export const SUPPORTED_AI_LOCALES = ['ar', 'en', 'es', 'ja', 'ko', 'pt', 'zh'] as const;

export type SupportedAiLocale = (typeof SUPPORTED_AI_LOCALES)[number];

export function isSupportedAiLocale(value: string): value is SupportedAiLocale {
  return (SUPPORTED_AI_LOCALES as readonly string[]).includes(value);
}

const LOCALE_LANGUAGE_NAME: Record<SupportedAiLocale, string> = {
  ar: 'árabe',
  en: 'inglês',
  es: 'espanhol',
  ja: 'japonês',
  ko: 'coreano',
  pt: 'português do Brasil',
  zh: 'chinês (mandarim)',
};

export function languageNameFor(locale: SupportedAiLocale): string {
  return LOCALE_LANGUAGE_NAME[locale];
}
