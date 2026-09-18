import { isLocale, type Locale } from "./config";

// Mapeamento país (ISO 3166-1 alpha-2) -> idioma suportado, usado só como
// palpite de primeira visita (ver src/proxy.ts). O usuário sempre pode trocar
// manualmente via language-switcher, que grava o cookie NEXT_LOCALE e passa a
// ter prioridade sobre este palpite.
const countryToLocale: Record<string, Locale> = {
  // Português
  BR: "pt",
  PT: "pt",
  AO: "pt",
  MZ: "pt",
  CV: "pt",
  GW: "pt",
  ST: "pt",
  TL: "pt",

  // Espanhol
  ES: "es",
  MX: "es",
  AR: "es",
  CO: "es",
  CL: "es",
  PE: "es",
  VE: "es",
  EC: "es",
  GT: "es",
  CU: "es",
  BO: "es",
  DO: "es",
  HN: "es",
  PY: "es",
  SV: "es",
  NI: "es",
  CR: "es",
  PA: "es",
  UY: "es",
  GQ: "es",

  // Chinês
  CN: "zh",
  TW: "zh",
  HK: "zh",
  MO: "zh",

  // Japonês
  JP: "ja",

  // Coreano
  KR: "ko",
  KP: "ko",

  // Árabe
  SA: "ar",
  AE: "ar",
  EG: "ar",
  MA: "ar",
  DZ: "ar",
  TN: "ar",
  IQ: "ar",
  JO: "ar",
  KW: "ar",
  QA: "ar",
  BH: "ar",
  OM: "ar",
  YE: "ar",
  SY: "ar",
  LB: "ar",
  LY: "ar",
  SD: "ar",
  PS: "ar",

  // Inglês
  US: "en",
  GB: "en",
  CA: "en",
  AU: "en",
  NZ: "en",
  IE: "en",
  ZA: "en",
  SG: "en",
};

export function localeFromCountry(countryCode: string): Locale | undefined {
  const locale = countryToLocale[countryCode.toUpperCase()];
  return locale && isLocale(locale) ? locale : undefined;
}
